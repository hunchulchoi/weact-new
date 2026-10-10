# CP134: popup exposure periods

MVP issue: WK158999-67. The existing popup workspace now switches between its
recently modified list and a seven-day exposure overview. The overview uses only
the verified current response, at most 20 records, and its server `asOf` basis.
It does not fetch another collection or invent a total.

Dates and times use Asia/Seoul. An enabled popup intersects a day when its start
is before the day ends and its exclusive end is after the day starts. Draft and
stopped records are counted separately. Day buttons support arrow keys, Home and
End, with a single keyboard tab stop and a readable daily agenda. Bars are
decorative; exact start and end times remain text.

Preview and edit reuse the workspace's existing handlers and permissions. A
refresh clears old data, an authority failure clears the view, and read-only
users see preview controls. The approved original green is `#146d63`.

Evidence: 29 new tests and 101 related tests passed after genuine missing-module
and workspace-wiring failures. Root validation uses a staged snapshot. This is
UI development; customer schedule inputs, customer writes and general write-gate
activation are not part of this checkpoint. Real viewport acceptance follows
deployment.
