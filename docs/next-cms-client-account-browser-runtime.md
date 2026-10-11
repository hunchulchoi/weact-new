# CMS account browser runtime — CP356

`/admin/client-accounts` now renders `AuthenticatedClientAccounts` after the existing native account read succeeds. The browser can refresh the fixed `/api/cms/client-accounts` endpoint. SSR passes only the existing bounded projection and the server's boolean fixture transport readiness. Source URL, cookies, native nonce, account metadata, and credentials do not enter server component props.

The default readiness is false. The existing `ClientAccountPage.canEdit:false` contract is retained: this is a read projection, not account mutation authority. Existing config still restricts enabled writes to the fixture scope and excludes the public Stage origin. This checkpoint does not change those gates or provision an account.

With fixture readiness enabled, a reviewed change reaches the existing confirmation and exactly one same-origin POST. The original mutation UUID and passwords are sent unchanged. The confirmation clears password inputs before awaiting the transport. No automatic POST retry or browser persistence is added.

A successful POST is followed by a fresh GET. The actor, native version, target state, display name, minimal account delegation, and unrelated members must agree with the current receipt. Only then does the confirmation completion replace the visible list. Its sanitized receipt can be a new object, so completion compares the six exact fields rather than object identity. A successful POST followed by an unreadable or inconsistent list discards the old list and asks the user to refresh authority. Auth failures clear the old account UI.

Browser responses have a 5-second deadline, 64 KiB ceiling, copied stream chunks, strict JSON media type and UTF-8, BOM rejection, bound content length, fixed status errors and nonblocking cleanup. Ignored aborts cancel late bodies without acquiring their reader. No private response text is shown. A shared pure account projection decoder is reused by server and browser.

Tests first failed for the missing browser transport/runtime, then for completion receipt object identity and the missing SSR seam. These tests cover fixed endpoints, raw credential preservation, current-version checks, malformed responses, authority loss, ambiguous outcomes, source replacement and no retries. These are simulated browser/HTTP tests, not actual signed Stage account writes or remote SQL concurrency evidence.
