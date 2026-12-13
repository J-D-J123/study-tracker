(function (root) {
  function studyTrend(current, previous, comparison = 'the previous 7 days') {
    if (current == null || previous == null ||
        !Number.isFinite(Number(current)) || !Number.isFinite(Number(previous))) {
      return { direction: 'flat', symbol: '', label: 'N/A', description: 'Weekly comparison is unavailable because study totals could not be loaded.' };
    }
    current = Math.max(0, Number(current) || 0);
    previous = Math.max(0, Number(previous));
    if (current === previous) return { direction: 'flat', symbol: '—', label: '0.0%', description: `No change from ${comparison}.` };
    if (previous === 0) return { direction: 'up', symbol: '▲', label: 'New', description: `Study time increased from zero in ${comparison}; a percentage cannot be calculated.` };
    const increase = current > previous;
    const percent = Math.abs((current - previous) / previous * 100);
    const amount = percent < 0.05 ? '<0.1' : percent.toFixed(1);
    return {
      direction: increase ? 'up' : 'down', symbol: increase ? '▲' : '▼',
      label: `${increase ? '+' : '−'}${amount}%`,
      description: `${percent < 0.05 ? 'Less than 0.1' : amount}% ${increase ? 'more' : 'less'} study time than ${comparison}.`
    };
  }
  if (typeof module !== 'undefined') module.exports = { studyTrend };
  else root.studyTrend = studyTrend;
})(typeof window === 'undefined' ? globalThis : window);
