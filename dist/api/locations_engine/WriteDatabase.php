<?php
declare(strict_types=1);
namespace Pokelar\Locations;
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }


/** Internal candidate port; not a new database or a public API. */
interface WriteDatabase {
    public function atomic(callable $work): mixed;
    public function rows(string $sql, array $params = []): array;
    public function execute(string $sql, array $params = []): int;
    public function insertId(): int;
}

/** The runtime integration MUST provide the approved cross-domain transaction
 * boundary, acquire the relevant locks and retry/translate deadlocks and unique
 * conflicts. No implicit begin/commit or arbitrary lock ordering here. */
final class PdoLocationDatabase implements WriteDatabase {
    private \Closure $boundary;
    private bool $active=false;
    public function __construct(private \PDO $pdo, callable $boundary) {
        $this->boundary=\Closure::fromCallable($boundary);
    }
    public function atomic(callable $work): mixed {
        if($this->active) throw new \LogicException('NESTED_LOCATION_TRANSACTION');
        return ($this->boundary)($this->pdo,function()use($work){
            if(!$this->pdo->inTransaction())throw new \LogicException('TRANSACTION_REQUIRED');
            $this->active=true;
            try{return $work();}finally{$this->active=false;}
        });
    }
    private function statement(string $sql,array $params): \PDOStatement {
        if(!$this->active||!$this->pdo->inTransaction())throw new \LogicException('TRANSACTION_REQUIRED');
        $s=$this->pdo->prepare($sql);
        if(!$s||!$s->execute($params))throw new \RuntimeException('LOCATION_SQL_FAILED');
        return $s;
    }
    public function rows(string $sql,array $params=[]):array{return $this->statement($sql,$params)->fetchAll(\PDO::FETCH_ASSOC);}
    public function execute(string $sql,array $params=[]):int{return $this->statement($sql,$params)->rowCount();}
    public function insertId():int {
        if(!$this->active||!$this->pdo->inTransaction())throw new \LogicException('TRANSACTION_REQUIRED');
        $id=$this->pdo->lastInsertId();
        if(!is_string($id)||!ctype_digit($id)||(float)$id>9007199254740991||(int)$id<1)throw new \RuntimeException('INVALID_INSERT_ID');
        return (int)$id;
    }
}
