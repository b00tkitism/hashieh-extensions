export const DRAFT_FIXTURE_URL = 'https://draft-owner-fixture.invalid/';

export function draftFixtureRequestKind(url, resourceType) {
  if (url === DRAFT_FIXTURE_URL && resourceType === 'document') return 'document';
  if (resourceType === 'image' && url.startsWith(`blob:${DRAFT_FIXTURE_URL}`)) return 'local-image';
  return 'blocked';
}
