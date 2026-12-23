function json(value, status = 200) {
  return Response.json(value, {
    status,
    headers: { 'Cache-Control': status === 200 ? 'public, max-age=60' : 'no-store' },
  });
}

function summarize(rows, key) {
  const totals = new Map();
  for (const row of rows) {
    const value = row[key];
    totals.set(value, (totals.get(value) || 0) + row.downloads);
  }
  return Object.fromEntries([...totals].sort(([left], [right]) => left.localeCompare(right)));
}

export async function onRequestGet({ env }) {
  try {
    const db = env.DOWNLOAD_STATS;
    const [packages, days] = await db.batch([
      db.prepare(`
        SELECT source, target, tag, platform, package_kind, asset_name, SUM(count) AS downloads
        FROM download_counts
        GROUP BY source, target, tag, platform, package_kind, asset_name
        ORDER BY source, target, tag, package_kind, asset_name
      `),
      db.prepare(`
        SELECT day, SUM(count) AS downloads
        FROM download_counts
        GROUP BY day
        ORDER BY day
      `),
    ]);

    const rows = packages.results;
    const daily = days.results;
    const sourceTargets = rows.map((row) => ({ ...row, sourceTarget: `${row.source}/${row.target}` }));
    const months = daily.map((row) => ({ ...row, month: row.day.slice(0, 7) }));
    return json({
      metric: 'tracked website download requests',
      timezone: 'Asia/Shanghai',
      total: rows.reduce((sum, row) => sum + row.downloads, 0),
      firstRecordedDay: daily[0]?.day ?? null,
      latestRecordedDay: daily.at(-1)?.day ?? null,
      bySource: summarize(rows, 'source'),
      byTarget: summarize(rows, 'target'),
      bySourceTarget: summarize(sourceTargets, 'sourceTarget'),
      byVersion: summarize(rows, 'tag'),
      byPlatform: summarize(rows, 'platform'),
      byPackage: summarize(rows, 'package_kind'),
      byDay: summarize(daily, 'day'),
      byMonth: summarize(months, 'month'),
      releasePackages: rows,
    });
  } catch (error) {
    console.error('Download stats query failed', String(error));
    return json({ error: 'Download statistics are currently unavailable' }, 503);
  }
}
