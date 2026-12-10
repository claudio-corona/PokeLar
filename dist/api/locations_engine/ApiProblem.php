<?php
declare(strict_types=1);
namespace Pokelar\Locations;
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }

final class ApiProblem extends \RuntimeException {
    public function __construct(public readonly int $http,public readonly string $problem,?string $message=null){parent::__construct($message??$problem,$http);}
}
