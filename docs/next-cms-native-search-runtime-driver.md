# CP234: MySQL PDO support in the native runtime

MVP #61: the pinned native deployment image now installs `pdo_mysql` through the
official PHP image helper, matching the existing isolated search source tool.
The pinned WordPress base has PDO but no MySQL PDO driver. The independent native
source/prepare/query commands therefore could not connect from that deployment
image even when their configuration was valid.

This image capability is installed before the pinned vendor installer and all
application COPYs, so application edits still reuse the compiled driver and
verified Relevanssi layers. No PHP source, DB credentials, connection, new
service, local DB/MinIO instance or WordPress bootstrap is introduced by this
build instruction. The entrypoint, PHP-FPM command and existing runtime gate
configuration stay exact.

## TDD

The configuration test initially fails on the missing build instruction. An
actual container from the exact CP228 product image separately fails the driver
check (`artifacts/next-cms-cp234-runtime-driver-image-red.log`). The new image must
report loaded `pdo_mysql` and PDO driver `mysql` with networking disabled,
readonly root and dropped capabilities. Compiling/loading an extension alone is
not a live DB query or independent search activation; stage qualification and a
full-corpus current-source/Nori preparation remain separate evidence.
