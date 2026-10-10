# CP135: replace a selected link card's URL

MVP issue: WK158999-47. A selected editable link card now accepts a new HTTPS
address, fetches metadata through the existing authenticated service, and shows a
review before explicit replacement. If the service returns a different canonical
address, that reviewed final address is visible before applying it.

The current title is kept by default. Applying a fetched title requires a separate
checkbox. The old URL's description is replaced by the newly fetched description
or cleared when absent; the old thumbnail is cleared. Undo restores the previous
URL, description and complete thumbnail identity as a separate history step.

Actions require the same current editor, selected node, position, owner, document
version and scope. The owner uses the existing nine-resource metadata contract.
Busy, inert, composition, stale selection and late asynchronous results cannot
apply a replacement. The UI bounds the whole lookup at 15 seconds, including
callbacks that ignore cancellation; backend timeout and URL policies are unchanged.

Evidence: actual missing-module, wiring and composition-state failures preceded
fixes. The initial feature had 44 new tests and 149 related tests passing; root
review then found missing standalone owner validation. Six genuine boundary
failures led to 19 additional owner and native-resource parity tests. The focused
owner/photo replacement run passed 90 tests, and the type check passed.

Actual OS IME and authenticated stage acceptance are separate qualifications.
This checkpoint adds editor behavior; it does not open a general write gate or
write customer data during validation.
