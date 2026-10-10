<?php
declare(strict_types=1);
$file=__DIR__.'/../../scripts/search/native-module-loader.php';
if(!is_file($file))throw new RuntimeException('Native search module loader missing');
require_once $file;
$expected=realpath(__DIR__.'/../../wp-content/plugins/weact-core/src').'/';
if(NativeSearchModuleLoader::directory()!==$expected)throw new RuntimeException('Repository module root mismatch');
foreach(['WEACT_NATIVE_CONTENTS_SEARCH_DRY_RUN_LIBRARY_ONLY','WEACT_NATIVE_CORPUS_SEARCH_DRY_RUN_LIBRARY_ONLY','WEACT_NATIVE_INDEX_PREPARE_DRY_RUN_LIBRARY_ONLY','WEACT_NATIVE_SEARCH_QUERY_DRY_RUN_LIBRARY_ONLY']as$name)define($name,true);
foreach(['native-contents-source-dry-run.php','native-corpus-source-dry-run.php','native-index-prepare-dry-run.php','native-search-query-dry-run.php']as$name)require_once __DIR__.'/../../scripts/search/'.$name;
foreach(['NativeContentsSourceDryRun','NativeCorpusSourceDryRun','NativeIndexPrepareDryRun','NativeSearchQueryDryRun','Weact\\NativeSearchService','Weact\\NativeSearchFileSnapshotStore']as$name)if(!class_exists($name,false))throw new RuntimeException('Native graph missing');
if(defined('ABSPATH')||function_exists('get_post')||function_exists('wp_remote_post'))throw new RuntimeException('Unexpected bootstrap');
echo "Native search module graph passed without bootstrap\n";
