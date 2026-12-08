<?php
declare(strict_types=1);
namespace Pokelar\Locations;
final class ApiProblem extends \RuntimeException {
    public function __construct(public readonly int $http,public readonly string $problem){parent::__construct($problem,$http);}
}
