<?php
declare(strict_types=1);
/** Clone-only MU entry. Root installs this only in its owned copied WP volume.
 * No production loader registration, WordPress loading, fixture creation or grants.
 */
if(!defined('ABSPATH')||!defined('WP_PLUGIN_DIR'))throw new RuntimeException('Private CMS fixture bootstrap refused');
$weactPrivateReadonlySource=WP_PLUGIN_DIR.'/weact-core/src/CmsPrivateFixtureReadonly.php';
if(!is_file($weactPrivateReadonlySource)||!is_readable($weactPrivateReadonlySource))throw new RuntimeException('Private CMS fixture bootstrap refused');
require_once $weactPrivateReadonlySource;
unset($weactPrivateReadonlySource);
\Weact\CmsPrivateFixtureReadonly::register();
$weactPrivateFixtureSource=WP_PLUGIN_DIR.'/weact-core/src/CmsPrivateFixtureBootstrap.php';
if(!is_file($weactPrivateFixtureSource)||!is_readable($weactPrivateFixtureSource))throw new RuntimeException('Private CMS fixture bootstrap refused');
require_once $weactPrivateFixtureSource;
unset($weactPrivateFixtureSource);
\Weact\CmsPrivateFixtureBootstrap::register(true);
