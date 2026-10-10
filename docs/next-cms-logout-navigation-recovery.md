# CP230: confirmed logout navigation recovery

The administrator entry's `EntryLogout` now separates a confirmed native session
logout from the following browser navigation. Previously, a successful logout
set an internal completion flag before navigating, but a thrown navigation
error left the UI permanently pending with a generic logout-failure message.
That could suggest retrying a command whose session was already destroyed.

## Actual behavior

Only the existing strict `{loggedOut:true}` response from the bounded same-origin
logout command marks completion. The button becomes disabled `로그아웃 완료`,
the status announces `로그아웃되었습니다. 로그인 화면으로 이동해 주세요.`,
and an ordinary keyboard-accessible link offers `로그인 화면으로 이동` at the
fixed same-context `/admin` path. Automatic navigation is still attempted once.
If it throws or remains blocked, the completion state and link remain usable;
the component does not label that as a failed session logout or send another
logout POST.

Actual request/receipt failures retain the generic Korean error and retryable
logout button, without claiming completion or revealing upstream messages.
The existing native cookie/token validation, Origin checks, request/body bounds,
timeout and server write gates are unchanged. No browser identity, token,
credential, redirect target or owner claim is added to the protocol.

Duplicate clicks remain blocked synchronously. The parent busy state remains
set after confirmed logout until navigation/unmount, preventing edits from a
now-ended session. Parent callback changes and rerenders do not reset the
confirmed receipt. Unmount aborts the request, clears the latest busy callback
and invalidates late results; a later entry mount cannot receive an old
completion. Status descriptions use React `useId` so multiple entries do not
share ambiguous DOM IDs.

## Scope and evidence

This is an actual existing administrator session UI change, not a new account,
permission management API or invented login screen. The repository currently
uses server-generated native login links; it has no `AccountsWorkspace`,
`PermissionWorkspace` or `EntryLogin` components to extend. No runtime account,
role, server session, customer data, database or deployment is changed here.

The installed Next client/server component guide was read before implementation.
Genuine RED reproduced missing recovery/completion and duplicate status IDs;
the new tests cover navigation failure, keyboard/fixed-path fallback, confirmed
duplicate suppression, rerender/unmount fencing, actual failure retry and status
ownership. Existing logout response/navigation and workspace regressions remain
required. Automatic navigation blocking is simulated at the browser navigation
function in offline tests; this checkpoint does not claim a new real browser or
native logout qualification.
