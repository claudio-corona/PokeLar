<?php
declare(strict_types=1);

function pokelar_handle_com(PDO $pdo, array $cfg, string $method, string $route): void
{
    if ($method === 'DELETE' && preg_match('#^/admin/com/messages/([1-9][0-9]*)$#D', $route, $match)) {
        $actor = pokelar_require_master($pdo, $cfg);
        $delete = $pdo->prepare('DELETE FROM com_messages WHERE id = ?');
        $delete->execute([$match[1]]);
        if ($delete->rowCount() > 0) {
            pokelar_log_operation($pdo, $actor, 'delete_com_message', 'com_messages', $match[1]);
        }
        pokelar_json(200, ['ok' => true]);
    }

    $master = $route === '/admin/com/messages';
    $messagesRoute = ($master || $route === '/com/messages') && in_array($method, ['GET', 'POST'], true);
    $unread = $route === '/com/unread' && $method === 'GET';
    $markRead = $route === '/com/messages/read' && $method === 'POST';
    if (!$messagesRoute && !$unread && !$markRead) return;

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

    if ($unread) {
        $query = $pdo->prepare(
            'SELECT COUNT(*) AS total, COALESCE(SUM(recipient_is_base = 1 OR sender_trainer_id IS NULL), 0) AS base
             FROM com_messages WHERE recipient_trainer_id = ? AND recipient_has_read = 0'
        );
        $query->execute([$trainerId]);
        $counts = $query->fetch();
        $base = (int) $counts['base'];
        pokelar_json(200, ['ok' => true, 'base' => $base, 'direct' => (int) $counts['total'] - $base]);
    }

    if ($markRead) {
        $ids = pokelar_read_json_body()['messageIds'] ?? null;
        if (!is_array($ids) || !array_is_list($ids) || !$ids || count($ids) > 120 ||
            array_filter($ids, static fn($id) => !is_int($id) || $id <= 0)) {
            pokelar_json(400, ['ok' => false, 'error' => 'Seleziona messaggi COM validi.']);
        }
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $update = $pdo->prepare(
            "UPDATE com_messages SET recipient_has_read = 1
             WHERE recipient_trainer_id = ? AND recipient_has_read = 0 AND id IN ({$placeholders})"
        );
        $update->execute([$trainerId, ...$ids]);
        pokelar_json(200, ['ok' => true]);
    }

    if ($method === 'GET') {
        $channel = is_string($_GET['channel'] ?? null) ? trim($_GET['channel']) : '';
        $query = $pdo->prepare(
            "SELECT m.*, recipient.name AS recipient_name
             FROM com_messages m
             LEFT JOIN trainers recipient ON recipient.id = m.recipient_trainer_id
             WHERE (? = '' OR m.channel = ?) AND (
                ? = 1 OR m.recipient_trainer_id = ? OR
                    (m.sender_trainer_id = ? AND (m.recipient_trainer_id IS NOT NULL OR m.recipient_is_base = 1))
             )
             ORDER BY CASE WHEN m.recipient_trainer_id = ? AND m.recipient_has_read = 0 THEN 1 ELSE 0 END DESC,
                 m.id DESC LIMIT 120"
        );
        $query->execute([$channel, $channel, (int) $master, $trainerId, $trainerId, $master ? null : $trainerId]);
        $messages = array_map(static function (array $message) use ($master, $trainerId): array {
            if ($master || (int) $message['recipient_trainer_id'] !== $trainerId) {
                unset($message['recipient_has_read']);
            }
            return $message;
        }, $query->fetchAll());
        usort($messages, static fn($a, $b) => $a['id'] <=> $b['id']);
        pokelar_json(200, ['ok' => true, 'messages' => $messages]);
    }

    $body = pokelar_read_json_body();
    $message = is_string($body['message'] ?? null) ? trim($body['message']) : '';
    if ($message === '' || mb_strlen($message) > 4000) {
        pokelar_json(400, ['ok' => false, 'error' => 'Scrivi un messaggio tra 1 e 4.000 caratteri.']);
    }

    $positiveId = static fn($id) => (is_int($id) || is_string($id))
        ? filter_var($id, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]])
        : false;
    if (isset($body['radioChannel'])) {
        pokelar_json(400, ['ok' => false, 'error' => 'Seleziona Campo Base o un PG come destinatario.']);
    }
    $recipientIsBase = !$master && ($body['recipientIsBase'] ?? false) === true;
    $recipients = $master ? ($body['recipientTrainerIds'] ?? []) : [$body['recipientTrainerId'] ?? null];
    if ($recipientIsBase && isset($body['recipientTrainerId'])) {
        pokelar_json(400, ['ok' => false, 'error' => 'Seleziona un solo destinatario.']);
    }
    if ($recipientIsBase) $recipients = [null];
    if (!is_array($recipients) || !array_is_list($recipients) || !$recipients || count($recipients) > 120) {
        pokelar_json(400, ['ok' => false, 'error' => 'Seleziona da 1 a 120 destinatari.']);
    }
    if (!$recipientIsBase) {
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

    $channel = $body['channel'] ?? 'COM Diretto';
    if (!is_string($channel) || trim($channel) === '' || mb_strlen($channel) > 120) {
        pokelar_json(400, ['ok' => false, 'error' => 'Canale COM non valido.']);
    }
    $pdo->beginTransaction();
    try {
        $add = $pdo->prepare(
            'INSERT INTO com_messages (channel, sender_trainer_id, recipient_trainer_id, recipient_is_base, sender_name, message, recipient_has_read)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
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
                mb_substr($sender['name'] ?? 'Campo Base', 0, 120), $message, (int) ($recipientId === null)]);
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
