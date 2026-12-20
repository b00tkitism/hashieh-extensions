export declare const TRUSTED_REDIRECT_DOMAINS: string[];
export declare const ALLOWED_REDIRECT_PROTOCOLS: Set<string>;
export declare function isAllowedRedirectTarget(redirectUri: string, options: {
    currentHostname: string;
}): boolean;
