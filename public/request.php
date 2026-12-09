<?php
// 「特定済」の女優名の削除・訂正の依頼の受け口（/contact のフォームから）
// 依頼は公開フォルダの外（ホームの avtaizen-contact/inbox.jsonl）に1行ずつ保存する。メールは使わない。読むのは SSH で
// 「名前の削除」で品番の形が正しいものは avtaizen-contact/remove.txt にも足す → 次の朝の更新で、その作品の特定済の名前を外す（daily.yml → data.ts）
// ボット対策：hidden の欄（website）に何か入っていたら捨てる。文字数に上限
header('Content-Type: text/html; charset=utf-8');
header('X-Robots-Tag: noindex');
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { header('Location: /contact', true, 303); exit; }
$trap = trim($_POST['website'] ?? '');
$kind = mb_substr(trim($_POST['kind'] ?? ''), 0, 20);
$code = mb_substr(trim($_POST['code'] ?? ''), 0, 200);
$body = mb_substr(trim($_POST['body'] ?? ''), 0, 4000);
$reply = mb_substr(trim($_POST['reply'] ?? ''), 0, 200);
// 品番：URL（/works/xxx-123）でも品番そのままでもよい
$slug = '';
if (preg_match('#/works/([a-z0-9_-]+)#i', $code, $m)) { $slug = strtolower($m[1]); }
elseif (preg_match('#^[a-z0-9_]+-?[0-9]+[a-z]?$#i', $code)) { $slug = strtolower($code); }
$ok = $trap === '' && $code !== '' && in_array($kind, ['remove', 'fix', 'other'], true);
if ($ok) {
  $home = preg_match('#^(/home/[^/]+)#', __DIR__, $h) ? $h[1] : dirname(__DIR__, 2);
  $dir = $home . '/avtaizen-contact';
  if (!is_dir($dir)) { mkdir($dir, 0700, true); }
  $row = ['at' => date('c'), 'kind' => $kind, 'code' => $code, 'slug' => $slug, 'body' => $body, 'reply' => $reply];
  file_put_contents($dir . '/inbox.jsonl', json_encode($row, JSON_UNESCAPED_UNICODE) . "\n", FILE_APPEND | LOCK_EX);
  if ($kind === 'remove' && $slug !== '') { file_put_contents($dir . '/remove.txt', $slug . "\n", FILE_APPEND | LOCK_EX); }
}
?><!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>ご依頼の受付｜AV大全</title>
<style>body{font-family:system-ui,sans-serif;max-width:560px;margin:48px auto;padding:0 16px;line-height:1.8;color:#1d1b1e}a{color:#c0392b}</style></head>
<body>
<?php if ($ok): ?>
<h1>受け付けました</h1>
<?php if ($kind === 'remove' && $slug !== ''): ?>
<p>ご依頼ありがとうございます。<?= htmlspecialchars(strtoupper($slug), ENT_QUOTES) ?> の「特定済」の女優名は、次の更新（毎朝）で外します。</p>
<?php else: ?>
<p>ご依頼ありがとうございます。内容を確かめ、できるだけ早く対応します。返信先を書いていただいた場合は、そちらにご連絡します。</p>
<?php endif; ?>
<?php else: ?>
<h1>送れませんでした</h1>
<p>品番かページのURLと、ご依頼の種類を入れて、もう一度お試しください。</p>
<?php endif; ?>
<p><a href="/contact">依頼のページへ戻る</a> ・ <a href="/">トップへ</a></p>
</body></html>
