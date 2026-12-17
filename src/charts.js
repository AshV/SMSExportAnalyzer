(function (root) {
  'use strict';

  var WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  var CATEGORY_HEX = {
    amber: '#d97706',
    rose: '#e11d48',
    emerald: '#059669',
    orange: '#ea580c',
    sky: '#0284c7',
    red: '#dc2626',
    purple: '#7c3aed',
    fuchsia: '#c026d3',
    teal: '#0d9488'
  };

  function getTooltip() {
    var tip = document.getElementById('chart-tooltip');
    if (!tip) {
      tip = document.createElement('div');
      tip.id = 'chart-tooltip';
      tip.className = 'chart-tooltip hidden';
      document.body.appendChild(tip);
    }
    return tip;
  }

  function bindTooltip(el, htmlFn) {
    var tip = getTooltip();
    el.addEventListener('mouseenter', function () {
      tip.innerHTML = htmlFn();
      tip.classList.remove('hidden');
    });
    el.addEventListener('mousemove', function (e) {
      var pad = 14;
      var x = e.clientX + pad;
      var y = e.clientY + pad;
      var rect = tip.getBoundingClientRect();
      if (x + rect.width > window.innerWidth - 10) x = e.clientX - rect.width - pad;
      if (y + rect.height > window.innerHeight - 10) y = e.clientY - rect.height - pad;
      tip.style.left = Math.max(8, x) + 'px';
      tip.style.top = Math.max(8, y) + 'px';
    });
    el.addEventListener('mouseleave', function () {
      tip.classList.add('hidden');
    });
  }

  function emptyState(container, msg) {
    container.innerHTML = '<div class="chart-empty">' + esc(msg || 'No data to display') + '</div>';
  }

  /**
   * Renders stacked daily activity bar chart (Received / Sent / Carrier Alerts).
   * Clicking a bar triggers onSelectDate(dateKey).
   */
  function renderDailyTimeline(container, daily, options) {
    options = options || {};
    if (!daily || !daily.length) {
      return emptyState(container, 'No dated messages available');
    }

    var width = Math.max(360, container.clientWidth || 680);
    var height = 220;
    var pad = { top: 18, right: 16, bottom: 34, left: 38 };
    var innerW = width - pad.left - pad.right;
    var innerH = height - pad.top - pad.bottom;

    var maxVal = Math.max(1, daily.reduce(function (m, d) { return Math.max(m, d.total); }, 0));
    var yMax = maxVal <= 5 ? 5 : Math.ceil(maxVal * 1.15);
    var step = innerW / daily.length;
    var barW = Math.max(6, Math.min(38, step * 0.68));

    var gridSvg = '';
    var ticks = 4;
    for (var t = 0; t <= ticks; t++) {
      var val = Math.round((yMax / ticks) * t);
      var y = pad.top + innerH - (val / yMax) * innerH;
      gridSvg +=
        '<line x1="' + pad.left + '" y1="' + y.toFixed(1) + '" x2="' + (width - pad.right) + '" y2="' + y.toFixed(1) + '" class="chart-grid" />' +
        '<text x="' + (pad.left - 8) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end" class="chart-axis-text">' + val + '</text>';
    }

    var labelEvery = Math.max(1, Math.ceil(daily.length / 8));
    var barsSvg = '';
    daily.forEach(function (d, idx) {
      var cx = pad.left + idx * step + step / 2;
      var x = cx - barW / 2;
      var curY = pad.top + innerH;

      var recvH = (d.received / yMax) * innerH;
      var sentH = (d.sent / yMax) * innerH;
      var alertH = (d.alerts / yMax) * innerH;

      barsSvg += '<g class="chart-bar-group" data-date="' + esc(d.dateKey) + '" data-idx="' + idx + '" tabindex="0" role="button" aria-label="' + esc(d.displayDate + ': ' + d.total + ' messages') + '">';
      barsSvg += '<rect x="' + (cx - step / 2).toFixed(1) + '" y="' + pad.top + '" width="' + step.toFixed(1) + '" height="' + innerH + '" fill="transparent" />';

      if (d.received > 0) {
        curY -= recvH;
        barsSvg += '<rect x="' + x.toFixed(1) + '" y="' + curY.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(1.5, recvH).toFixed(1) + '" rx="2" class="bar-received" />';
      }
      if (d.sent > 0) {
        curY -= sentH;
        barsSvg += '<rect x="' + x.toFixed(1) + '" y="' + curY.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(1.5, sentH).toFixed(1) + '" rx="2" class="bar-sent" />';
      }
      if (d.alerts > 0) {
        curY -= alertH;
        barsSvg += '<rect x="' + x.toFixed(1) + '" y="' + curY.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(3, alertH).toFixed(1) + '" rx="2" class="bar-alert" />';
      }
      if (d.bursts > 0) {
        var dotY = Math.max(pad.top + 4, curY - 7);
        barsSvg += '<circle cx="' + cx.toFixed(1) + '" cy="' + dotY.toFixed(1) + '" r="3.6" class="bar-burst-dot" />';
      }

      if (idx % labelEvery === 0 || idx === daily.length - 1) {
        barsSvg += '<text x="' + cx.toFixed(1) + '" y="' + (height - 10) + '" text-anchor="middle" class="chart-axis-text">' + esc(d.displayShortDate) + '</text>';
      }
      barsSvg += '</g>';
    });

    container.innerHTML =
      '<svg viewBox="0 0 ' + width + ' ' + height + '" class="chart-svg" role="img" aria-label="Daily message activity">' +
        gridSvg + barsSvg +
      '</svg>' +
      '<div class="chart-legend">' +
        '<span><i class="dot dot-received"></i>Received</span>' +
        '<span><i class="dot dot-sent"></i>Sent</span>' +
        '<span><i class="dot dot-alert"></i>Carrier Alert</span>' +
        '<span><i class="dot dot-burst"></i>Burst Day</span>' +
        '<span class="legend-hint">Click any day to inspect messages</span>' +
      '</div>';

    var groups = container.querySelectorAll('.chart-bar-group');
    groups.forEach(function (g) {
      var d = daily[parseInt(g.getAttribute('data-idx'), 10)];
      bindTooltip(g, function () {
        return (
          '<div class="tip-title">' + esc(d.displayDate) + '</div>' +
          '<div class="tip-row"><span>Received</span><strong>' + d.received + '</strong></div>' +
          '<div class="tip-row"><span>Sent</span><strong>' + d.sent + '</strong></div>' +
          (d.alerts ? '<div class="tip-row"><span>Alerts (missed calls)</span><strong>' + d.alerts + ' (' + d.missedCalls + ')</strong></div>' : '') +
          (d.bursts ? '<div class="tip-row"><span>Bursts</span><strong>' + d.bursts + ' (' + d.burstMessages + ' msgs)</strong></div>' : '') +
          (d.flagged ? '<div class="tip-row"><span>Flagged</span><strong>' + d.flagged + '</strong></div>' : '') +
          '<div class="tip-foot">Click to open in Conversation</div>'
        );
      });
      g.addEventListener('click', function () {
        if (options.onSelectDate) options.onSelectDate(d.dateKey);
      });
    });
  }

  function buildBandSegments(start, end) {
    if (start === end) return [];
    if (start < end) return [[start, end]];
    var segs = [];
    if (start < 24) segs.push([start, 24]);
    if (end > 0) segs.push([0, end]);
    return segs;
  }

  /**
   * Renders 24-hour distribution bar chart shading all configured time-of-day windows
   * (including wrap-around Late Night ranges like 23:00–05:00).
   */
  function renderHourlyChart(container, hourly, options) {
    options = options || {};
    var defs = options.timeWindowDefs || [
      { id: 'latenight', label: 'Late Night', start: 0, end: 5 },
      { id: 'morning', label: 'Morning', start: 5, end: 12 },
      { id: 'afternoon', label: 'Afternoon', start: 12, end: 17 },
      { id: 'evening', label: 'Evening', start: 17, end: 0 }
    ];
    var width = Math.max(320, container.clientWidth || 520);
    var height = 216;
    var pad = { top: 22, right: 12, bottom: 32, left: 34 };
    var innerW = width - pad.left - pad.right;
    var innerH = height - pad.top - pad.bottom;

    var maxVal = Math.max(1, hourly.reduce(function (m, h) { return Math.max(m, h.total); }, 0));
    var yMax = maxVal <= 4 ? 4 : Math.ceil(maxVal * 1.15);
    var step = innerW / 24;
    var barW = Math.max(5, step * 0.68);

    // Dynamic shading for all 4 configured time-of-day windows
    var bandsSvg = '';
    defs.forEach(function (def) {
      var segs = buildBandSegments(def.start, def.end);
      var cls = 'chart-band-' + def.id;
      var labelCls = def.id === 'latenight' ? 'chart-night-label' : 'chart-band-label';
      segs.forEach(function (seg) {
        var bx = pad.left + seg[0] * step;
        var bw = (seg[1] - seg[0]) * step;
        bandsSvg += '<rect x="' + bx.toFixed(1) + '" y="' + pad.top + '" width="' + bw.toFixed(1) + '" height="' + innerH + '" class="' + cls + '" />';
        if (bw >= 34) {
          var shortLbl = def.id === 'latenight' ? 'Late night' : def.label;
          bandsSvg += '<text x="' + (bx + bw / 2).toFixed(1) + '" y="' + (pad.top + 11) + '" text-anchor="middle" class="' + labelCls + '">' + esc(shortLbl) + '</text>';
        }
      });
    });

    var gridSvg = '';
    for (var t = 0; t <= 3; t++) {
      var val = Math.round((yMax / 3) * t);
      var y = pad.top + innerH - (val / yMax) * innerH;
      gridSvg +=
        '<line x1="' + pad.left + '" y1="' + y.toFixed(1) + '" x2="' + (width - pad.right) + '" y2="' + y.toFixed(1) + '" class="chart-grid" />' +
        '<text x="' + (pad.left - 6) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end" class="chart-axis-text">' + val + '</text>';
    }

    var barsSvg = '';
    hourly.forEach(function (h) {
      var cx = pad.left + h.hour * step + step / 2;
      var x = cx - barW / 2;
      var curY = pad.top + innerH;
      var recvH = (h.received / yMax) * innerH;
      var sentH = (h.sent / yMax) * innerH;
      var alertH = (h.alerts / yMax) * innerH;

      barsSvg += '<g class="chart-bar-group" data-hour="' + h.hour + '">';
      barsSvg += '<rect x="' + (cx - step / 2).toFixed(1) + '" y="' + pad.top + '" width="' + step.toFixed(1) + '" height="' + innerH + '" fill="transparent" />';
      if (h.received > 0) {
        curY -= recvH;
        barsSvg += '<rect x="' + x.toFixed(1) + '" y="' + curY.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(1.5, recvH).toFixed(1) + '" rx="2" class="bar-received" />';
      }
      if (h.sent > 0) {
        curY -= sentH;
        barsSvg += '<rect x="' + x.toFixed(1) + '" y="' + curY.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(1.5, sentH).toFixed(1) + '" rx="2" class="bar-sent" />';
      }
      if (h.alerts > 0) {
        curY -= alertH;
        barsSvg += '<rect x="' + x.toFixed(1) + '" y="' + curY.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(2, alertH).toFixed(1) + '" rx="2" class="bar-alert" />';
      }
      if (h.hour % 3 === 0) {
        barsSvg += '<text x="' + cx.toFixed(1) + '" y="' + (height - 10) + '" text-anchor="middle" class="chart-axis-text">' + (h.hour < 10 ? '0' + h.hour : h.hour) + '</text>';
      }
      barsSvg += '</g>';
    });

    container.innerHTML =
      '<svg viewBox="0 0 ' + width + ' ' + height + '" class="chart-svg" role="img" aria-label="Hourly message distribution">' +
        bandsSvg + gridSvg + barsSvg +
      '</svg>';

    container.querySelectorAll('.chart-bar-group').forEach(function (g) {
      var hr = parseInt(g.getAttribute('data-hour'), 10);
      var h = hourly[hr];
      bindTooltip(g, function () {
        var nextHr = (hr + 1) % 24;
        var range = (hr < 10 ? '0' + hr : hr) + ':00–' + (nextHr < 10 ? '0' + nextHr : nextHr) + ':00';
        return (
          '<div class="tip-title">' + range + '</div>' +
          '<div class="tip-row"><span>Total</span><strong>' + h.total + '</strong></div>' +
          '<div class="tip-row"><span>Received</span><strong>' + h.received + '</strong></div>' +
          '<div class="tip-row"><span>Sent</span><strong>' + h.sent + '</strong></div>' +
          (h.alerts ? '<div class="tip-row"><span>Alerts</span><strong>' + h.alerts + '</strong></div>' : '') +
          '<div class="tip-foot">Click to filter hour</div>'
        );
      });
      g.addEventListener('click', function () {
        if (options.onSelectHour) options.onSelectHour(hr);
      });
    });
  }

  /**
   * Renders 7-day × 24-hour activity heatmap.
   */
  function renderHeatmap(container, heatmap, options) {
    options = options || {};
    var maxCell = 0;
    for (var wd = 0; wd < 7; wd++) {
      for (var hr = 0; hr < 24; hr++) {
        if (heatmap[wd][hr].total > maxCell) maxCell = heatmap[wd][hr].total;
      }
    }
    if (maxCell === 0) return emptyState(container, 'No timestamp data');

    var html = '<div class="heatmap-wrap"><div class="heatmap-grid">';
    html += '<div class="hm-corner"></div>';
    for (var h = 0; h < 24; h++) {
      html += '<div class="hm-hlabel">' + (h % 3 === 0 ? (h < 10 ? '0' + h : h) : '') + '</div>';
    }
    for (var d = 0; d < 7; d++) {
      html += '<div class="hm-dlabel">' + WEEKDAYS[d] + '</div>';
      for (var hr2 = 0; hr2 < 24; hr2++) {
        var cell = heatmap[d][hr2];
        var ratio = cell.total ? (cell.total / maxCell) : 0;
        var level = 0;
        if (ratio > 0.75) level = 4;
        else if (ratio > 0.45) level = 3;
        else if (ratio > 0.2) level = 2;
        else if (ratio > 0) level = 1;
        html += '<button type="button" class="hm-cell hm-l' + level + '" data-wd="' + d + '" data-hr="' + hr2 + '" aria-label="' + WEEKDAYS[d] + ' ' + hr2 + ':00 - ' + cell.total + ' messages"></button>';
      }
    }
    html += '</div></div>';
    html += '<div class="heatmap-legend"><span>Less</span><i class="hm-swatch hm-l0"></i><i class="hm-swatch hm-l1"></i><i class="hm-swatch hm-l2"></i><i class="hm-swatch hm-l3"></i><i class="hm-swatch hm-l4"></i><span>More</span></div>';
    container.innerHTML = html;

    container.querySelectorAll('.hm-cell').forEach(function (el) {
      var wd2 = parseInt(el.getAttribute('data-wd'), 10);
      var hr3 = parseInt(el.getAttribute('data-hr'), 10);
      var c = heatmap[wd2][hr3];
      bindTooltip(el, function () {
        return (
          '<div class="tip-title">' + WEEKDAYS[wd2] + ' · ' + (hr3 < 10 ? '0' + hr3 : hr3) + ':00</div>' +
          '<div class="tip-row"><span>Total</span><strong>' + c.total + '</strong></div>' +
          '<div class="tip-row"><span>Received</span><strong>' + c.received + '</strong></div>' +
          '<div class="tip-row"><span>Sent</span><strong>' + c.sent + '</strong></div>' +
          (c.alerts ? '<div class="tip-row"><span>Alerts</span><strong>' + c.alerts + '</strong></div>' : '')
        );
      });
      el.addEventListener('click', function () {
        if (c.total > 0 && options.onSelectCell) options.onSelectCell(wd2, hr3);
      });
    });
  }

  /**
   * Renders interactive horizontal bar chart for thematic categories, stacked by Received vs Sent.
   */
  function renderCategoryBars(container, categories, totalTextMessages, options) {
    options = options || {};
    var maxVal = Math.max(1, categories.reduce(function (m, c) { return Math.max(m, c.count); }, 0));
    if (!categories.length) return emptyState(container, 'No categories configured');

    var html = '<div class="hbar-list">';
    categories.forEach(function (c) {
      var recv = c.received || 0;
      var sent = c.sent || 0;
      var other = Math.max(0, c.count - recv - sent);
      var recvW = Math.round((recv / maxVal) * 1000) / 10;
      var sentW = Math.round((sent / maxVal) * 1000) / 10;
      var otherW = Math.round((other / maxVal) * 1000) / 10;
      var share = totalTextMessages ? Math.round((c.count / totalTextMessages) * 100) : 0;
      var hex = CATEGORY_HEX[c.color] || '#4f46e5';
      html +=
        '<div class="hbar-row" data-cat-row="' + esc(c.id) + '">' +
          '<div class="hbar-meta">' +
            '<button type="button" class="hbar-main" data-cat="' + esc(c.id) + '" title="' + esc(c.description || '') + '">' +
              '<span class="hbar-label"><i class="hbar-dot" style="background:' + hex + '"></i>' + esc(c.label) + '</span>' +
            '</button>' +
            '<span class="hbar-split-btns">' +
              '<button type="button" class="dir-pill-btn recv" data-cat-dir="Received" data-cat="' + esc(c.id) + '"' + (recv ? '' : ' disabled') + ' title="View ' + recv + ' Received messages matching ' + esc(c.label) + '">R:' + recv + '</button>' +
              '<button type="button" class="dir-pill-btn sent" data-cat-dir="Sent" data-cat="' + esc(c.id) + '"' + (sent ? '' : ' disabled') + ' title="View ' + sent + ' Sent messages matching ' + esc(c.label) + '">S:' + sent + '</button>' +
              '<span class="hbar-val"><strong>' + c.count + '</strong> <small>(' + share + '%)</small></span>' +
            '</span>' +
          '</div>' +
          '<button type="button" class="hbar-track stacked" data-cat="' + esc(c.id) + '" title="' + esc(c.label + ' — Received: ' + recv + ', Sent: ' + sent + '. Click to view all.') + '">' +
            (recvW > 0 ? '<span class="hbar-fill-seg hbar-fill-recv" style="width:' + recvW + '%"></span>' : '') +
            (sentW > 0 ? '<span class="hbar-fill-seg hbar-fill-sent" style="width:' + sentW + '%"></span>' : '') +
            (otherW > 0 ? '<span class="hbar-fill-seg hbar-fill-other" style="width:' + otherW + '%"></span>' : '') +
          '</button>' +
        '</div>';
    });
    html += '</div>' +
      '<div class="chart-legend">' +
        '<span><i class="dot dot-received"></i>Received</span>' +
        '<span><i class="dot dot-sent"></i>Sent</span>' +
        '<span class="legend-hint">Click R or S pill to filter by side</span>' +
      '</div>';
    container.innerHTML = html;

    container.querySelectorAll('[data-cat]:not([data-cat-dir])').forEach(function (el) {
      el.addEventListener('click', function () {
        if (options.onSelectCategory) options.onSelectCategory(el.getAttribute('data-cat'));
      });
    });
    container.querySelectorAll('[data-cat-dir]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var dir = btn.getAttribute('data-cat-dir');
        var cid = btn.getAttribute('data-cat');
        if (options.onSelectDirectionCategory) options.onSelectDirectionCategory(dir, cid);
        else if (options.onSelectCategory) options.onSelectCategory(cid);
      });
    });
  }

  function formatRatio(val) {
    return val >= 10 ? String(Math.round(val)) : val.toFixed(1);
  }

  function rateBadgeHtml(recvPct, sentPct, recvCount, sentCount) {
    if (!recvCount && !sentCount) return '<span class="rate-badge">—</span>';
    if (recvCount > 0 && !sentCount) return '<span class="rate-badge recv">Received only</span>';
    if (sentCount > 0 && !recvCount) return '<span class="rate-badge sent">Sent only</span>';
    if (!recvPct || !sentPct) return '<span class="rate-badge">—</span>';
    var ratio = recvPct / sentPct;
    if (ratio >= 1.15) return '<span class="rate-badge recv">' + formatRatio(ratio) + '&times; R</span>';
    var inv = sentPct / recvPct;
    if (inv >= 1.15) return '<span class="rate-badge sent">' + formatRatio(inv) + '&times; S</span>';
    return '<span class="rate-badge">Similar</span>';
  }

  /**
   * Renders a neutral side-by-side directional breakdown (Received vs Sent) for profanity, slurs, abuse, threats, and other signals.
   */
  function renderDirectionalBreakdown(container, dirSummary, options) {
    options = options || {};
    if (!dirSummary || !dirSummary.categories) return emptyState(container, 'No directional data');

    var rAdv = dirSummary.receivedAdverse || 0;
    var sAdv = dirSummary.sentAdverse || 0;
    var advTotal = rAdv + sAdv + (dirSummary.otherAdverse || 0);
    var rAdvShare = advTotal ? Math.round((rAdv / advTotal) * 100) : 0;
    var sAdvShare = advTotal ? Math.round((sAdv / advTotal) * 100) : 0;
    var rText = dirSummary.receivedText || 0;
    var sText = dirSummary.sentText || 0;
    var totalText = rText + sText + (dirSummary.otherText || 0);
    var rVolPct = totalText ? Math.round((rText / totalText) * 100) : 0;
    var sVolPct = totalText ? Math.round((sText / totalText) * 100) : 0;

    var balanceText = 'No abuse/threat matches';
    var balanceSub = 'Volume split: ' + rText + ' Received (' + rVolPct + '%) vs ' + sText + ' Sent (' + sVolPct + '%)';
    if (advTotal > 0) {
      if (rAdv > 0 && sAdv === 0) {
        balanceText = 'Received only (' + rAdv + ' of ' + advTotal + ')';
      } else if (sAdv > 0 && rAdv === 0) {
        balanceText = 'Sent only (' + sAdv + ' of ' + advTotal + ')';
      } else {
        var rRatio = (dirSummary.sentAdversePct > 0) ? (dirSummary.receivedAdversePct / dirSummary.sentAdversePct) : 0;
        var sRatio = (dirSummary.receivedAdversePct > 0) ? (dirSummary.sentAdversePct / dirSummary.receivedAdversePct) : 0;
        if (rRatio >= 1.15) {
          balanceText = formatRatio(rRatio) + '&times; higher rate in Received';
        } else if (sRatio >= 1.15) {
          balanceText = formatRatio(sRatio) + '&times; higher rate in Sent';
        } else {
          balanceText = 'Similar per-message rate';
        }
      }
      balanceSub = 'Share of abuse/threat msgs: ' + rAdvShare + '% Recv / ' + sAdvShare + '% Sent';
    }

    var adverseRows = dirSummary.categories.filter(function (c) { return c.isAdverse; });
    var otherRows = dirSummary.categories.filter(function (c) { return !c.isAdverse; });

    function buildRows(list) {
      return list.map(function (c) {
        var hex = CATEGORY_HEX[c.color] || '#4f46e5';
        var rCell = c.received
          ? '<button type="button" class="dir-count-btn recv" data-dir-filter="Received" data-cat-filter="' + esc(c.id) + '" title="View Received messages matching ' + esc(c.label) + '"><strong>' + c.received + '</strong> <small>(' + c.receivedPct + '%)</small></button>'
          : '<span class="muted">0 <small>(0%)</small></span>';
        var sCell = c.sent
          ? '<button type="button" class="dir-count-btn sent" data-dir-filter="Sent" data-cat-filter="' + esc(c.id) + '" title="View Sent messages matching ' + esc(c.label) + '"><strong>' + c.sent + '</strong> <small>(' + c.sentPct + '%)</small></button>'
          : '<span class="muted">0 <small>(0%)</small></span>';
        var totCell = c.count
          ? '<button type="button" class="dir-count-btn" data-dir-filter="all" data-cat-filter="' + esc(c.id) + '" title="View all messages matching ' + esc(c.label) + '">' + c.count + '</button>'
          : '<span class="muted">0</span>';
        return (
          '<tr>' +
            '<td><span class="hbar-label"><i class="hbar-dot" style="background:' + hex + '"></i>' + esc(c.label) + '</span></td>' +
            '<td class="num">' + totCell + '</td>' +
            '<td class="num">' + rCell + '</td>' +
            '<td class="num">' + sCell + '</td>' +
            '<td class="dir-share-cell">' +
              '<div class="dir-mini-bar" title="Share of hits — Received: ' + c.receivedShare + '%, Sent: ' + c.sentShare + '%">' +
                '<div class="hbar-fill-recv" style="width:' + c.receivedShare + '%"></div>' +
                '<div class="hbar-fill-sent" style="width:' + c.sentShare + '%"></div>' +
              '</div>' +
              '<span class="dir-share-text">' + c.receivedShare + '% / ' + c.sentShare + '%</span>' +
            '</td>' +
            '<td class="num">' + rateBadgeHtml(c.receivedPct, c.sentPct, c.received, c.sent) + '</td>' +
          '</tr>'
        );
      }).join('');
    }

    var html =
      '<div class="dir-summary-grid">' +
        '<button type="button" class="dir-summary-card dir-card-recv" data-dir-filter="Received" data-cat-filter="adverse"' + (rAdv ? '' : ' disabled') + '>' +
          '<div class="dir-card-label"><i class="dot dot-received"></i>Received — Abuse / Threat</div>' +
          '<div class="dir-card-value">' + rAdv + ' <small>msgs (' + dirSummary.receivedAdversePct + '% of Recv)</small></div>' +
          '<div class="dir-card-sub">Out of ' + rText + ' received text msgs &middot; ' + dirSummary.receivedFlagged + ' any signal (' + dirSummary.receivedFlaggedPct + '%)</div>' +
        '</button>' +
        '<button type="button" class="dir-summary-card dir-card-sent" data-dir-filter="Sent" data-cat-filter="adverse"' + (sAdv ? '' : ' disabled') + '>' +
          '<div class="dir-card-label"><i class="dot dot-sent"></i>Sent — Abuse / Threat</div>' +
          '<div class="dir-card-value">' + sAdv + ' <small>msgs (' + dirSummary.sentAdversePct + '% of Sent)</small></div>' +
          '<div class="dir-card-sub">Out of ' + sText + ' sent text msgs &middot; ' + dirSummary.sentFlagged + ' any signal (' + dirSummary.sentFlaggedPct + '%)</div>' +
        '</button>' +
        '<div class="dir-summary-card dir-card-balance static">' +
          '<div class="dir-card-label">Per-Message Rate Comparison</div>' +
          '<div class="dir-card-value balance">' + balanceText + '</div>' +
          '<div class="dir-card-sub">' + esc(balanceSub) + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="table-scroll" style="margin-top:12px">' +
        '<table class="data-table dir-signal-table">' +
          '<thead>' +
            '<tr>' +
              '<th>Signal Category</th>' +
              '<th class="num">Total</th>' +
              '<th class="num">Received (% of Recv)</th>' +
              '<th class="num">Sent (% of Sent)</th>' +
              '<th>Hit Share (R / S)</th>' +
              '<th class="num">Rate Ratio</th>' +
            '</tr>' +
          '</thead>' +
          '<tbody>' +
            (adverseRows.length
              ? '<tr class="dir-group-row"><td colspan="6">Profanity, Slurs, Abuse &amp; Threats</td></tr>' + buildRows(adverseRows)
              : '') +
            (otherRows.length
              ? '<tr class="dir-group-row"><td colspan="6">Other Thematic Signals (Context)</td></tr>' + buildRows(otherRows)
              : '') +
          '</tbody>' +
        '</table>' +
      '</div>';

    container.innerHTML = html;

    container.querySelectorAll('[data-dir-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!options.onFilter) return;
        options.onFilter(btn.getAttribute('data-dir-filter'), btn.getAttribute('data-cat-filter'));
      });
    });
  }

  /**
   * Renders message length bucket bar chart.
   */
  function renderLengthBuckets(container, buckets) {
    var maxVal = Math.max(1, buckets.reduce(function (m, b) { return Math.max(m, b.count); }, 0));
    var html = '<div class="hbar-list">';
    buckets.forEach(function (b) {
      var pct = Math.round((b.count / maxVal) * 100);
      html +=
        '<div class="hbar-item static">' +
          '<div class="hbar-meta"><span class="hbar-label">' + esc(b.label) + '</span><span class="hbar-val"><strong>' + b.count + '</strong></span></div>' +
          '<div class="hbar-track"><div class="hbar-fill length-fill" style="width:' + pct + '%"></div></div>' +
        '</div>';
    });
    html += '</div>';
    container.innerHTML = html;
  }

  /**
   * Renders interactive 4-window Time-of-Day breakdown (Late Night, Morning, Afternoon, Evening).
   */
  function renderTimeOfDayBreakdown(container, timeOfDay, options) {
    options = options || {};
    if (!timeOfDay || !timeOfDay.length) return emptyState(container, 'No time-of-day data');

    var BAND_COLORS = {
      indigo: '#4f46e5',
      amber: '#d97706',
      sky: '#0284c7',
      violet: '#7c3aed'
    };

    var html = '<div class="tod-grid">';
    timeOfDay.forEach(function (t) {
      var color = BAND_COLORS[t.color] || '#4f46e5';
      html +=
        '<button type="button" class="tod-card" data-tod="' + esc(t.id) + '">' +
          '<div class="tod-top">' +
            '<span class="tod-name"><i class="hbar-dot" style="background:' + color + '"></i>' + esc(t.label) + '</span>' +
            '<span class="tod-range mono">' + esc(t.rangeLabel) + '</span>' +
          '</div>' +
          '<div class="tod-metrics">' +
            '<strong class="tod-count">' + t.textCount + '</strong>' +
            '<span class="tod-pct">' + t.pct + '% of text</span>' +
          '</div>' +
          '<div class="hbar-track"><div class="hbar-fill" style="width:' + t.pct + '%;background:' + color + '"></div></div>' +
          '<div class="tod-foot">' +
            '<span>' + t.received + 'R / ' + t.sent + 'S' + (t.alerts ? ' · ' + t.alerts + 'A' : '') + '</span>' +
            (t.burstCount ? '<span class="mini-pill burst">' + t.burstCount + ' burst' + (t.burstCount === 1 ? '' : 's') + '</span>' : '<span class="muted">0 bursts</span>') +
          '</div>' +
        '</button>';
    });
    html += '</div>';
    container.innerHTML = html;

    container.querySelectorAll('.tod-card').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (options.onSelectWindow) options.onSelectWindow(btn.getAttribute('data-tod'));
      });
    });
  }

  /**
   * Renders SVG scatter timeline showing WHEN rapid-fire bursts happened
   * (Date on X axis vs Hour of Day 00–23 on Y axis), shaded by configured time windows.
   */
  function renderBurstTimeline(container, bursts, options) {
    options = options || {};
    if (!bursts || !bursts.length) {
      return emptyState(container, 'No burst windows detected under current threshold');
    }

    var defs = options.timeWindowDefs || [];
    var width = Math.max(360, container.clientWidth || 680);
    var height = 220;
    var pad = { top: 18, right: 20, bottom: 32, left: 44 };
    var innerW = width - pad.left - pad.right;
    var innerH = height - pad.top - pad.bottom;

    var minTs = bursts.reduce(function (m, b) { return Math.min(m, b.startTs); }, Infinity);
    var maxTs = bursts.reduce(function (m, b) { return Math.max(m, b.startTs); }, -Infinity);
    var sameSpan = maxTs === minTs;
    var span = Math.max(86400000, maxTs - minTs);
    var maxCount = Math.max(1, bursts.reduce(function (m, b) { return Math.max(m, b.count); }, 0));

    var bandsSvg = '';
    defs.forEach(function (def) {
      var segs = buildBandSegments(def.start, def.end);
      var cls = 'chart-band-' + def.id;
      segs.forEach(function (seg) {
        var yTop = pad.top + (seg[0] / 24) * innerH;
        var bh = ((seg[1] - seg[0]) / 24) * innerH;
        bandsSvg += '<rect x="' + pad.left + '" y="' + yTop.toFixed(1) + '" width="' + innerW + '" height="' + bh.toFixed(1) + '" class="' + cls + '" />';
      });
    });

    var gridSvg = '';
    [0, 6, 12, 18, 24].forEach(function (hr) {
      var y = pad.top + (hr / 24) * innerH;
      var lbl = (hr < 10 ? '0' : '') + hr + ':00';
      gridSvg +=
        '<line x1="' + pad.left + '" y1="' + y.toFixed(1) + '" x2="' + (width - pad.right) + '" y2="' + y.toFixed(1) + '" class="chart-grid" />' +
        '<text x="' + (pad.left - 7) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end" class="chart-axis-text">' + lbl + '</text>';
    });

    // X-axis date ticks (start / end, or single centered label)
    var minBurst = bursts.reduce(function (m, b) { return b.startTs < m.startTs ? b : m; }, bursts[0]);
    var maxBurst = bursts.reduce(function (m, b) { return b.startTs > m.startTs ? b : m; }, bursts[0]);
    var axisSvg = '';
    if (sameSpan) {
      axisSvg += '<text x="' + (pad.left + innerW / 2).toFixed(1) + '" y="' + (height - 10) + '" text-anchor="middle" class="chart-axis-text">' + esc(minBurst.dateDisplay) + '</text>';
    } else {
      axisSvg += '<text x="' + pad.left + '" y="' + (height - 10) + '" text-anchor="start" class="chart-axis-text">' + esc(minBurst.dateDisplay) + '</text>';
      axisSvg += '<text x="' + (width - pad.right) + '" y="' + (height - 10) + '" text-anchor="end" class="chart-axis-text">' + esc(maxBurst.dateDisplay) + '</text>';
    }

    var dotsSvg = '';
    bursts.forEach(function (b, idx) {
      var x = sameSpan
        ? pad.left + innerW / 2
        : pad.left + ((b.startTs - minTs) / span) * innerW;
      var dt = new Date(b.startTs);
      var hourFrac = dt.getHours() + dt.getMinutes() / 60;
      var y = pad.top + (hourFrac / 24) * innerH;
      var r = 6 + (b.count / maxCount) * 8;
      var isSel = options.selectedBurstId && options.selectedBurstId === b.id;
      var cls = 'burst-point' + (b.possibleBatchDelivery ? ' batch' : '') + (isSel ? ' selected' : '');
      dotsSvg +=
        '<g class="chart-bar-group" data-burst-idx="' + idx + '" tabindex="0" role="button" aria-label="Burst ' + b.number + '">' +
          '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + r.toFixed(1) + '" class="' + cls + '" />' +
          '<text x="' + x.toFixed(1) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="middle" class="burst-point-label">' + b.number + '</text>' +
        '</g>';
    });

    var hint = options.clickHint || 'Click to isolate burst';
    container.innerHTML =
      '<svg viewBox="0 0 ' + width + ' ' + height + '" class="chart-svg" role="img" aria-label="Burst timeline by date and hour">' +
        bandsSvg + gridSvg + axisSvg + dotsSvg +
      '</svg>' +
      '<div class="chart-legend">' +
        '<span><i class="dot dot-burst"></i>Rapid burst</span>' +
        '<span><i class="dot dot-batch"></i>Possible batch/queued</span>' +
        '<span class="legend-hint">Bubble size = message count · ' + esc(hint) + '</span>' +
      '</div>';

    container.querySelectorAll('[data-burst-idx]').forEach(function (el) {
      var b = bursts[parseInt(el.getAttribute('data-burst-idx'), 10)];
      bindTooltip(el, function () {
        return (
          '<div class="tip-title">Burst #' + b.number + ' · ' + esc(b.timeOfDayLabel || 'Window') + '</div>' +
          '<div class="tip-row"><span>When</span><strong>' + esc(b.dateDisplay) + '</strong></div>' +
          '<div class="tip-row"><span>Time</span><strong>' + esc(b.startTime) + '–' + esc(b.endTime) + '</strong></div>' +
          '<div class="tip-row"><span>Volume</span><strong>' + b.count + ' msgs (' + b.ratePerMin + '/min)</strong></div>' +
          '<div class="tip-row"><span>Split</span><strong>' + b.received + 'R / ' + b.sent + 'S</strong></div>' +
          (b.possibleBatchDelivery ? '<div class="tip-row"><span>Note</span><strong>Possible batch/queued</strong></div>' : '') +
          '<div class="tip-foot">' + esc(hint) + '</div>'
        );
      });
      el.addEventListener('click', function () {
        if (options.onSelectBurst) options.onSelectBurst(b.id);
      });
    });
  }

  root.SMSCharts = {
    CATEGORY_HEX: CATEGORY_HEX,
    renderDailyTimeline: renderDailyTimeline,
    renderHourlyChart: renderHourlyChart,
    renderTimeOfDayBreakdown: renderTimeOfDayBreakdown,
    renderBurstTimeline: renderBurstTimeline,
    renderHeatmap: renderHeatmap,
    renderCategoryBars: renderCategoryBars,
    renderDirectionalBreakdown: renderDirectionalBreakdown,
    renderLengthBuckets: renderLengthBuckets
  };
})(typeof window !== 'undefined' ? window : globalThis);
