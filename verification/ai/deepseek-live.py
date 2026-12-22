import fcntl
import json
import os
from pathlib import Path
import stat
import sys
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener


PRIVATE = Path('/home/null/.local/state/betteraffine/ai-tests')
BASE_URL = 'https://api.deepseek.com'
MODEL = 'deepseek-flash'
MAX_OUTPUT = 256
RESERVATION_CENTS = 5
BUDGET_CENTS = 500
MARKER = 'AFFINEQAOK'


class ProbeError(Exception):
    pass


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, response, code, message, headers, new_url):
        return None


def require(condition, message):
    if not condition:
        raise ProbeError(message)


def read_key():
    descriptor = os.open(PRIVATE / 'deepseek.key', os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(descriptor) as source:
        metadata = os.fstat(source.fileno())
        require(stat.S_ISREG(metadata.st_mode), 'Credential is not a regular file')
        require(stat.S_IMODE(metadata.st_mode) == 0o600, 'Credential must have mode 0600')
        require(metadata.st_uid == os.getuid(), 'Credential has a different owner')
        key = source.read(1024).strip()
    require(key.startswith('sk-') and len(key) < 200, 'Invalid credential format')
    return key


def reserve_request(cents=RESERVATION_CENTS, request_count=1):
    require(type(cents) is int and 0 < cents <= BUDGET_CENTS,
            'Invalid reservation amount')
    require(type(request_count) is int and 0 < request_count <= 100,
            'Invalid reserved request count')
    descriptor = os.open(
        PRIVATE / 'deepseek-budget.json',
        os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW,
        0o600,
    )
    with os.fdopen(descriptor, 'r+') as ledger:
        fcntl.flock(ledger, fcntl.LOCK_EX)
        metadata = os.fstat(ledger.fileno())
        require(stat.S_ISREG(metadata.st_mode), 'Budget ledger must be a regular file')
        require(stat.S_IMODE(metadata.st_mode) == 0o600, 'Budget ledger must be private')
        require(metadata.st_uid == os.getuid(), 'Budget ledger has a different owner')
        recorded = ledger.read()
        state = json.loads(recorded) if recorded else {'reservedCents': 0, 'requests': 0}
        require(type(state.get('reservedCents')) is int and state['reservedCents'] >= 0,
                'Invalid existing reservation total')
        require(type(state.get('requests')) is int and state['requests'] >= 0,
                'Invalid existing request count')
        reserved = state['reservedCents'] + cents
        require(reserved <= BUDGET_CENTS, 'Authorized test budget exhausted')
        state = {'reservedCents': reserved, 'requests': state['requests'] + request_count}
        ledger.seek(0)
        ledger.write(json.dumps(state) + '\n')
        ledger.truncate()
        ledger.flush()
        os.fsync(ledger.fileno())
    return state


def request_api(opener, key, path, body=None, stream=False):
    data = json.dumps(body).encode() if body is not None else None
    require(data is None or len(data) <= 16384, 'Probe input exceeds token-cost bound')
    if body is not None:
        require(body['model'] == MODEL, 'Unexpected model')
        require(body.get('max_tokens', body.get('max_output_tokens')) == MAX_OUTPUT,
                'Probe output limit missing')
    budget = reserve_request()
    request = Request(
        BASE_URL + path,
        data=data,
        headers={'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'},
        method='POST' if data is not None else 'GET',
    )
    try:
        with opener.open(request, timeout=60) as response:
            require(response.status == 200, 'Provider returned non-success status')
            payload = response.read(1048577)
            require(len(payload) <= 1048576, 'Provider response exceeds limit')
            content_type = response.headers.get('Content-Type', '')
    except HTTPError as error:
        status = error.code
        error.close()
        raise ProbeError(f'Provider HTTP {status}') from None
    except ProbeError:
        raise
    except Exception:
        raise ProbeError('Provider transport failed; details suppressed') from None
    if stream:
        require('text/event-stream' in content_type, 'Expected streaming response')
        chunks = []
        completed = False
        for line in payload.decode().splitlines():
            if not line.startswith('data:'):
                continue
            data_line = line[5:].strip()
            if data_line == '[DONE]':
                completed = True
            else:
                chunks.append(json.loads(data_line))
        require(completed, 'Stream did not complete')
        return chunks, budget
    require('application/json' in content_type, 'Expected JSON response')
    return json.loads(payload), budget


def chat_body(messages, **options):
    return {
        'model': MODEL,
        'messages': messages,
        'max_tokens': MAX_OUTPUT,
        'thinking': {'type': 'disabled'},
        **options,
    }


def report(stage, budget, **values):
    print(json.dumps({
        'stage': stage,
        'passed': True,
        'liveProvider': True,
        'model': MODEL,
        'budgetLimitUSD': BUDGET_CENTS / 100,
        'reservedUpperBoundUSD': budget['reservedCents'] / 100,
        **values,
    }), flush=True)


def main():
    require(os.environ.get('BA_LIVE_AI_TESTS') == '1', 'Live test opt-in required')
    key = read_key()
    opener = build_opener(NoRedirect())
    models, budget = request_api(opener, key, '/models')
    require(any(model.get('id') == MODEL for model in models['data']), 'Model not listed')
    report('model-discovery', budget)

    messages = [{'role': 'user', 'content': f'Reply with exactly {MARKER} and nothing else.'}]
    chunks, budget = request_api(
        opener, key, '/chat/completions',
        chat_body(messages, stream=True, stream_options={'include_usage': True}),
        stream=True,
    )
    content = ''.join(
        choice.get('delta', {}).get('content') or ''
        for chunk in chunks for choice in chunk.get('choices', [])
    )
    print(json.dumps({
        'stage': 'chat-stream-observation',
        'contentCharacters': len(content),
        'containsMarker': MARKER in content,
        'finishReasons': sorted({choice.get('finish_reason') for chunk in chunks
                                 for choice in chunk.get('choices', [])
                                 if choice.get('finish_reason') in {'stop', 'length', 'tool_calls', 'content_filter'}}),
        'reasoningCharacters': sum(len(choice.get('delta', {}).get('reasoning_content') or '')
                                   for chunk in chunks for choice in chunk.get('choices', [])),
        'reservedUpperBoundUSD': budget['reservedCents'] / 100,
    }), flush=True)
    require(MARKER in content and len(content) <= 512, 'Streaming content check failed')
    require(any(choice.get('finish_reason') == 'stop'
                for chunk in chunks for choice in chunk.get('choices', [])),
            'Streaming finish reason missing')
    report('chat-stream', budget, chunks=len(chunks))

    tools = [{'type': 'function', 'function': {
        'name': 'qa_echo',
        'description': 'Return a synthetic QA marker. Does not access documents or services.',
        'parameters': {
            'type': 'object',
            'properties': {'value': {'type': 'string', 'enum': [MARKER]}},
            'required': ['value'],
            'additionalProperties': False,
        },
    }}]
    messages = [{'role': 'user', 'content': f'Call qa_echo with value {MARKER}. Then reply with its result only.'}]
    result, budget = request_api(opener, key, '/v1/chat/completions', chat_body(
        messages, tools=tools,
        tool_choice={'type': 'function', 'function': {'name': 'qa_echo'}},
    ))
    assistant = result['choices'][0]['message']
    calls = assistant.get('tool_calls', [])
    require(len(calls) == 1, 'Expected exactly one tool call')
    call = calls[0]
    require(call['type'] == 'function' and call['function']['name'] == 'qa_echo',
            'Unexpected tool requested')
    require(json.loads(call['function']['arguments']) == {'value': MARKER},
            'Unexpected tool arguments')
    report('tool-call', budget, function='qa_echo', versionedEndpoint=True)

    messages.extend([
        {'role': 'assistant', 'content': assistant.get('content'), 'tool_calls': calls},
        {'role': 'tool', 'tool_call_id': call['id'], 'content': MARKER},
    ])
    result, budget = request_api(opener, key, '/v1/chat/completions', chat_body(
        messages, tools=tools, tool_choice='none',
    ))
    require(result['choices'][0]['message']['content'].strip() == MARKER,
            'Tool result round-trip failed')
    report('tool-result-round-trip', budget)

    result, budget = request_api(opener, key, '/responses', {
        'model': MODEL,
        'input': f'Reply with exactly {MARKER} and nothing else.',
        'max_output_tokens': MAX_OUTPUT,
        'reasoning': {'effort': 'none'},
    })
    content = ''.join(
        part['text'] for item in result.get('output', [])
        if item.get('type') == 'message'
        for part in item.get('content', []) if part.get('type') == 'output_text'
    )
    require(content.strip() == MARKER, 'Responses content check failed')
    report('responses', budget, applicationIntegration=False, productionChanged=False)


if __name__ == '__main__':
    try:
        main()
    except ProbeError as error:
        print(json.dumps({'passed': False, 'error': str(error)}), flush=True)
        sys.exit(1)
    except Exception:
        print(json.dumps({'passed': False, 'error': 'Unexpected response or probe failure; details suppressed'}), flush=True)
        sys.exit(1)
