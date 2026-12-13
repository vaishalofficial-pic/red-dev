/**
 * ============================================================================
 * Stage 7 — Discord Role <-> Ace Group & Job Role Sync Module
 * ============================================================================
 * - GET /api/bridge/connect-check?discordId=... (ban status + roles + ace groups)
 * - POST /api/bridge/job-sync (add/remove Lawman & Doctor Discord roles)
 * ============================================================================
 */

'use strict';

module.exports = {
  name: 'perms',

  registerRoutes(app, ctx) {
    app.get('/api/bridge/connect-check', async (req, res) => {
      const discordId = req.query.discordId ? String(req.query.discordId) : null;
      if (!discordId) {
        return res.status(400).json({ ok: false, error: 'Missing discordId' });
      }

      // Auto-expire elapsed bans
      await ctx.pool.query(
        `UPDATE wh_moderation SET active = 0
         WHERE action = 'ban' AND active = 1 AND expires_at IS NOT NULL AND expires_at <= NOW()`
      );

      const [bans] = await ctx.pool.query(
        `SELECT id, reason, expires_at, created_at FROM wh_moderation
         WHERE action = 'ban' AND active = 1 AND target_discord_id = ?
         ORDER BY id DESC LIMIT 1`,
        [discordId]
      );

      if (bans.length > 0) {
        return res.json({ ok: true, banned: true, ban: bans[0], aceGroups: [], roles: [] });
      }

      const guild = await ctx.client.guilds.fetch(ctx.config.guildId);
      const member = await guild.members.fetch(discordId).catch(() => null);
      if (!member) {
        return res.json({ ok: true, banned: false, inGuild: false, whitelisted: false, roles: [], aceGroups: [] });
      }

      const roleKeys = [];
      for (const [key, roleId] of Object.entries(ctx.config.roles || {})) {
        if (roleId && member.roles.cache.has(roleId)) {
          roleKeys.push(key);
        }
      }

      const aceMap = ctx.settings.perms?.aceMap || {};
      const aceGroups = new Set();
      for (const key of roleKeys) {
        if (aceMap[key]) aceGroups.add(aceMap[key]);
      }

      const isStaff = ctx.perms.isStaff(member);
      const isAdmin = ctx.perms.isAdmin(member);
      const queuePriority = isAdmin ? 100 : isStaff ? 80 : ctx.perms.hasRole(member, 'supporter') ? 40 : 0;

      res.json({
        ok: true,
        banned: false,
        inGuild: true,
        whitelisted: ctx.perms.isPlayer(member),
        isStaff,
        isAdmin,
        queuePriority,
        roles: roleKeys,
        aceGroups: Array.from(aceGroups),
      });
    });

    app.post('/api/bridge/job-sync', async (req, res) => {
      const { discordId, jobName } = req.body || {};
      if (!discordId) {
        return res.status(400).json({ ok: false, error: 'Missing discordId' });
      }

      const guild = await ctx.client.guilds.fetch(ctx.config.guildId);
      const member = await guild.members.fetch(String(discordId)).catch(() => null);
      if (!member) {
        return res.status(404).json({ ok: false, error: 'Discord member not found' });
      }

      const jobMap = ctx.settings.perms?.jobRoles || {};
      const targetRoleKey = jobName ? jobMap[String(jobName).toLowerCase()] || null : null;
      const managedRoleKeys = Array.from(new Set(Object.values(jobMap)));

      for (const rk of managedRoleKeys) {
        const roleId = ctx.config.roles[rk];
        if (!roleId) continue;
        if (rk === targetRoleKey) {
          if (!member.roles.cache.has(roleId)) {
            await member.roles.add(roleId, `In-game job sync: ${jobName}`).catch(() => {});
          }
        } else if (member.roles.cache.has(roleId)) {
          await member.roles.remove(roleId, `In-game job changed to: ${jobName || 'none'}`).catch(() => {});
        }
      }

      res.json({ ok: true, syncedRole: targetRoleKey });
    });
  },
};
