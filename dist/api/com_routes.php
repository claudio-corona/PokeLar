<?php
declare(strict_types=1);

function pokelar_handle_com(PDO $pdo, array $cfg, string $method, string $route): void
{
    $master = $route === '/admin/com/messages';
    if (!$master && $route !== '/com/messages') return;
    if (!in_array($method, ['GET', 'POST'], true)) return;

    $user = $master ? pokelar_require_master($pdo, $cfg) : pokelar_require_auth($pdo, $cfg);
    $trainerId = (int) ($user['trainer_id'] ?? 0);
    $findTrainer = $pdo->prepare('SELECT id, name, trainer_type FROM trainers WHERE id = ? AND is_archived = 0');
    $sender = null;
    if (!$master) {
        $findTrainer->execute([$trainerId]);
        $sender = $findTrainer->fetch();
        if (!$sender || $sender['trainer_type'] !== 'PG') {
            pokelar_json(403, ['ok' => false, 'error' => 'Serve un PG attivo collegato all’account.']);
        }
    }

    if ($method === 'GET') {
        $channel = is_string($_GET['channel'] ?? null) ? trim($_GET['channel']) : '';
        $query = $pdo->prepare(
            "SELECT m.*, recipient.name AS recipient_name
             FROM com_messages m
             LEFT JOIN trainers recipient ON recipient.id = m.recipient_trainer_id
             WHERE (? = '' OR m.channel = ?) AND (
                ? = 1 OR m.sender_trainer_id = ? OR m.recipient_trainer_id = ? OR
                    (m.recipient_trainer_id IS NULL AND m.recipient_is_base = 0)
             )
             ORDER BY m.id DESC LIMIT 120"
        );
        $query->execute([$channel, $channel, (int) $master, $trainerId, $trainerId]);
        pokelar_json(200, ['ok' => true, 'messages' => array_reverse($query->fetchAll())]);
    }

    $body = pokelar_read_json_body();
    $message = is_string($body['message'] ?? null) ? trim($body['message']) : '';
    if ($message === '' || mb_strlen($message) > 4000) {
        pokelar_json(400, ['ok' => false, 'error' => 'Scrivi un messaggio tra 1 e 4.000 caratteri.']);
    }

    $positiveId = static fn($id) => (is_int($id) || is_string($id))
        ? filter_var($id, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]])
        : false;
    $radioChannel = $body['radioChannel'] ?? null;
    if ($radioChannel !== null && ($master || isset($body['recipientTrainerId']) || isset($body['recipientIsBase']) ||
        !in_array($radioChannel, ['Ch 1: Base Silph', 'Ch 2: Zona di Scavo', 'Ch 3: Emergenza SOS', 'Ch 4: Frequenza Libera'], true))) {
        pokelar_json(400, ['ok' => false, 'error' => 'Canale radio non valido.']);
    }
    $recipientIsBase = !$master && ($body['recipientIsBase'] ?? false) === true;
    $recipients = $master ? ($body['recipientTrainerIds'] ?? []) : [$body['recipientTrainerId'] ?? null];
    if ($recipientIsBase && isset($body['recipientTrainerId'])) {
        pokelar_json(400, ['ok' => false, 'error' => 'Seleziona un solo destinatario.']);
    }
    if ($recipientIsBase || $radioChannel !== null) $recipients = [null];
    if (!is_array($recipients) || !array_is_list($recipients) || !$recipients || count($recipients) > 120) {
        pokelar_json(400, ['ok' => false, 'error' => 'Seleziona da 1 a 120 destinatari.']);
    }
    if (!$recipientIsBase && $radioChannel === null) {
        $recipients = array_map($positiveId, $recipients);
        if (in_array(false, $recipients, true)) {
            pokelar_json(400, ['ok' => false, 'error' => 'Seleziona un destinatario valido.']);
        }
        $recipients = array_unique($recipients);
    }
    if ($master && isset($body['senderTrainerId'])) {
        $senderId = $positiveId($body['senderTrainerId']);
        $findTrainer->execute([$senderId ?: 0]);
        $sender = $findTrainer->fetch();
        if (!$sender) pokelar_json(400, ['ok' => false, 'error' => 'Mittente non disponibile.']);
    }

    $channel = $radioChannel ?? $body['channel'] ?? 'COM Diretto';
    if (!is_string($channel) || trim($channel) === '' || mb_strlen($channel) > 120) {
        pokelar_json(400, ['ok' => false, 'error' => 'Canale COM non valido.']);
    }
    $pdo->beginTransaction();
    try {
        $add = $pdo->prepare(
            'INSERT INTO com_messages (channel, sender_trainer_id, recipient_trainer_id, recipient_is_base, sender_name, message)
             VALUES (?, ?, ?, ?, ?, ?)'
        );
        $ids = [];
        foreach ($recipients as $recipientId) {
            if ($recipientId !== null) {
                $findTrainer->execute([$recipientId]);
                $recipient = $findTrainer->fetch();
                if (!$recipient || $recipient['trainer_type'] !== 'PG' || (!$master && $recipientId === $trainerId)) {
                    throw new DomainException('Uno dei destinatari non è un PG disponibile.');
                }
            }
            $add->execute([trim($channel), $sender['id'] ?? null, $recipientId, (int) $recipientIsBase,
                mb_substr($sender['name'] ?? 'Campo Base', 0, 120), $message]);
            $ids[] = (int) $pdo->lastInsertId();
        }
        $pdo->commit();
        pokelar_json(201, ['ok' => true, 'id' => $ids[0], 'ids' => $ids]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        if ($error instanceof DomainException) pokelar_json(400, ['ok' => false, 'error' => $error->getMessage()]);
        throw $error;
    }
}
