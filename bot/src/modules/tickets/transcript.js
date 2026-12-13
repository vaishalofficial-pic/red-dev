/**
 * ============================================================================
 * HTML Transcript Generator for Closed Telegrams
 * ============================================================================
 */

'use strict';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function generateTranscriptHtml({ ticket, messages, history }) {
  const msgHtml = messages
    .map((m) => {
      let attachHtml = '';
      if (m.attachments) {
        try {
          const list = typeof m.attachments === 'string' ? JSON.parse(m.attachments) : m.attachments;
          if (Array.isArray(list) && list.length > 0) {
            attachHtml =
              '<div class="attachments">' +
              list.map((u) => `<a href="${escapeHtml(u)}" target="_blank">${escapeHtml(u)}</a>`).join('<br/>') +
              '</div>';
          }
        } catch {
          // ignore malformed json
        }
      }
      return `
        <div class="msg ${m.is_staff ? 'staff' : 'user'}">
          <div class="meta">
            <strong>${escapeHtml(m.author_tag)}</strong> (${escapeHtml(m.author_id)})
            <span>${new Date(m.created_at).toISOString()}</span>
          </div>
          <div class="body">${escapeHtml(m.content || '').replace(/\n/g, '<br/>')}</div>
          ${attachHtml}
        </div>
      `;
    })
    .join('\n');

  const histHtml = history
    .map(
      (h) =>
        `<li><strong>${new Date(h.created_at).toISOString()}</strong> — ${escapeHtml(h.from_status || 'New')} &rarr; <strong>${escapeHtml(h.to_status)}</strong> by ${escapeHtml(h.changed_by)}${h.note ? ` (${escapeHtml(h.note)})` : ''}</li>`
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>West Haven Telegram ${escapeHtml(ticket.ticket_number)}</title>
  <style>
    body { font-family: Georgia, serif; background: #1e1a16; color: #f4ead5; margin: 0; padding: 24px; }
    .card { max-width: 900px; margin: 0 auto; background: #2b241e; border: 1px solid #8b5a2b; border-radius: 8px; padding: 24px; }
    h1, h2 { color: #d4af37; margin-top: 0; }
    .info { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; background: #221c17; padding: 12px; border-radius: 6px; margin-bottom: 20px; font-family: sans-serif; font-size: 14px; }
    .msg { padding: 10px 14px; border-left: 3px solid #8b5a2b; background: #241e19; margin-bottom: 10px; border-radius: 4px; font-family: sans-serif; }
    .msg.staff { border-left-color: #d4af37; }
    .meta { font-size: 12px; color: #cbb994; margin-bottom: 4px; }
    .meta span { float: right; }
    .body { font-size: 14px; line-height: 1.45; }
    .attachments { margin-top: 6px; font-size: 12px; }
    a { color: #e6c770; }
    ul { font-family: sans-serif; font-size: 13px; line-height: 1.6; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Telegram ${escapeHtml(ticket.ticket_number)} — ${escapeHtml(ticket.subject)}</h1>
    <div class="info">
      <div><strong>Type:</strong> ${escapeHtml(ticket.type)}</div>
      <div><strong>Status:</strong> ${escapeHtml(ticket.status)}</div>
      <div><strong>Reporter:</strong> ${escapeHtml(ticket.reporter_discord_id)}</div>
      <div><strong>Claimed By:</strong> ${escapeHtml(ticket.claimed_by || 'Unclaimed')}</div>
      <div><strong>Outcome:</strong> ${escapeHtml(ticket.outcome || 'N/A')}</div>
      <div><strong>Closed By:</strong> ${escapeHtml(ticket.closed_by || 'N/A')}</div>
    </div>
    <h2>Status History</h2>
    <ul>${histHtml || '<li>No status changes recorded.</li>'}</ul>
    <h2>Messages</h2>
    ${msgHtml || '<p>No messages recorded.</p>'}
  </div>
</body>
</html>`;
}

module.exports = { generateTranscriptHtml };
