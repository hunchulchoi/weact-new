# Independent search module loading

MVP issue: WK158999-61. Checkpoint CP240.

The product image stores command libraries under `/workspace/scripts/search`
and native modules under `/opt/weact/plugins/weact-core/src`. The previous
checkout-relative imports tried `/workspace/wp-content`, which does not exist
in the deployed image. A real image invocation failed before configuration
validation; that RED is preserved in `artifacts/next-cms-cp240-deployed-layout-red.log`.

The four independent source, corpus, prepare, and query commands share a
module loader. Its only candidates are the canonical repository source
directory and the immutable baked image source directory. Neither a request
nor an environment variable selects a path. A readable regular anchor and
canonical directory are required; missing modules fail without bootstrap.
Deployment entrypoint synchronization and the WordPress volume are not used
by these independent commands.

This change does not alter SQL, credentials, source permissions, search
configuration gates, snapshot writes, HTTP registration, or WordPress startup.
Repository graph tests load all four libraries without their command bodies,
database access, or WordPress bootstrap. Product image smoke checks separately
exercise the deployed layout and expect closed configuration gates to refuse
execution. These checks do not establish full live corpus or HTTP parity.
