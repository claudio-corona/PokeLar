<?php
declare(strict_types=1);
// Item models are shared globally. No copy of inventory or campaign data is allowed.
function pokelar_cam_item_copy_http(PDO $pdo,array $claims,string $method,string $route,array $body):?array{
    if(!str_starts_with($route,'/platform/item-model-copies'))return null;
    pokelar_cam_platform($pdo,$claims);
    pokelar_cam_deny(409,'ITEM_CATALOG_ALREADY_SHARED');
}
