(function (root) {
  'use strict';

  var MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  var HEADER_ALIASES = {
    datetime: ['datetime', 'date/time', 'timestamp', 'date_time', 'date', 'time', 'sent_at', 'received_at'],
    direction: ['direction', 'dir', 'folder', 'box', 'status', 'io'],
    contact: ['contact', 'name', 'contactname', 'contact_name', 'sender_name', 'display_name', 'person'],
    phone: ['phone', 'number', 'address', 'phonenumber', 'phone_number', 'sender', 'recipient', 'from_to'],
    content: ['content', 'body', 'message', 'text', 'msg', 'sms', 'snippet'],
    type: ['type', 'kind', 'protocol', 'msg_type', 'message_type', 'format']
  };

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function stripBom(text) {
    return text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text;
  }

  function normalizeLineEndings(text) {
    return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  }

  /**
   * RFC-4180 compliant CSV parser that tracks the 1-based starting line number
   * of every parsed record and gracefully tolerates multiline quoted fields,
   * escaped quotes (""), blank lines, and malformed EOF quotes.
   */
  function parseCsvRecords(input) {
    var text = normalizeLineEndings(stripBom(String(input || '')));
    var records = [];
    var warnings = [];
    var i = 0;
    var len = text.length;
    var line = 1;

    while (i < len) {
      // Skip completely empty lines between records
      while (i < len && text.charCodeAt(i) === 10) {
        i++;
        line++;
      }
      if (i >= len) break;

      var recordStartLine = line;
      var fields = [];
      var hasAnyContent = false;

      while (true) {
        var field = '';
        var quoted = false;

        if (i < len && text.charCodeAt(i) === 34) { // '"'
          quoted = true;
          i++; // skip opening quote
          var closed = false;
          while (i < len) {
            var ch = text.charCodeAt(i);
            if (ch === 34) {
              if (i + 1 < len && text.charCodeAt(i + 1) === 34) {
                field += '"';
                i += 2;
              } else {
                i++; // skip closing quote
                closed = true;
                break;
              }
            } else {
              if (ch === 10) line++;
              field += text[i];
              i++;
            }
          }
          if (!closed) {
            warnings.push('Unclosed quoted field starting near line ' + recordStartLine);
          }
          // Consume trailing characters before comma/newline (usually whitespace)
          while (i < len && text.charCodeAt(i) !== 44 && text.charCodeAt(i) !== 10) {
            var extra = text[i];
            if (extra !== ' ' && extra !== '\t') {
              field += extra;
            }
            i++;
          }
        } else {
          var start = i;
          while (i < len && text.charCodeAt(i) !== 44 && text.charCodeAt(i) !== 10) {
            i++;
          }
          field = text.slice(start, i);
        }

        if (quoted || field.length > 0) hasAnyContent = true;
        fields.push(field);

        if (i < len && text.charCodeAt(i) === 44) { // ','
          i++; // move past comma; next field may be empty at EOL
          continue;
        }
        if (i < len && text.charCodeAt(i) === 10) { // '\n'
          i++;
          line++;
        }
        break;
      }

      if (hasAnyContent || fields.length > 1) {
        records.push({ fields: fields, line: recordStartLine });
      }
    }

    return { records: records, warnings: warnings };
  }

  function canonicalHeaderKey(raw) {
    var norm = String(raw || '').trim().toLowerCase().replace(/\s+/g, '_');
    var keys = Object.keys(HEADER_ALIASES);
    for (var k = 0; k < keys.length; k++) {
      var target = keys[k];
      if (HEADER_ALIASES[target].indexOf(norm) !== -1) return target;
    }
    return null;
  }

  function detectHeaderRecord(records) {
    var maxScan = Math.min(records.length, 15);
    for (var r = 0; r < maxScan; r++) {
      var fields = records[r].fields;
      if (fields.length < 2) continue;
      var mapping = {};
      var matched = 0;
      for (var c = 0; c < fields.length; c++) {
        var key = canonicalHeaderKey(fields[c]);
        if (key && mapping[key] === undefined) {
          mapping[key] = c;
          matched++;
        }
      }
      if (matched >= 3 && mapping.content !== undefined && mapping.datetime !== undefined) {
        return { index: r, mapping: mapping, headers: fields.map(function (f) { return f.trim(); }) };
      }
    }
    // Relaxed fallback: match if content + any 1 other known column
    for (var r2 = 0; r2 < maxScan; r2++) {
      var f2 = records[r2].fields;
      if (f2.length < 2) continue;
      var m2 = {};
      var count2 = 0;
      for (var c2 = 0; c2 < f2.length; c2++) {
        var k2 = canonicalHeaderKey(f2[c2]);
        if (k2 && m2[k2] === undefined) {
          m2[k2] = c2;
          count2++;
        }
      }
      if (count2 >= 2 && m2.content !== undefined) {
        return { index: r2, mapping: m2, headers: f2.map(function (f) { return f.trim(); }) };
      }
    }
    return null;
  }

  function parsePreamble(records, headerIndex) {
    var lines = [];
    var exportedAt = null;
    var sourceApp = null;
    var sourceUrl = null;

    for (var i = 0; i < headerIndex; i++) {
      var joined = records[i].fields.join(',').trim();
      if (!joined) continue;
      lines.push(joined);

      var dtMatch = joined.match(/exported\s+on\s+(\d{4}-\d{2}-\d{2}(?:\s+\d{2}:\d{2}(?::\d{2})?)?)/i);
      if (dtMatch && !exportedAt) exportedAt = dtMatch[1];

      var appMatch = joined.match(/with\s+(.+?)(?:\s+https?:\/\/\S+|$)/i);
      if (appMatch && !sourceApp) sourceApp = appMatch[1].trim();

      var urlMatch = joined.match(/(https?:\/\/\S+)/i);
      if (urlMatch && !sourceUrl) sourceUrl = urlMatch[1].trim();
    }

    return {
      lines: lines,
      raw: lines.join('\n'),
      exportedAt: exportedAt,
      sourceApp: sourceApp,
      sourceUrl: sourceUrl
    };
  }

  function parseDateTime(raw) {
    var s = String(raw || '').trim();
    if (!s) return null;

    var year, month, day, hour = 0, min = 0, sec = 0;
    // YYYY-MM-DD HH:mm:ss (or with T, optional ms/Z)
    var m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (m) {
      year = parseInt(m[1], 10);
      month = parseInt(m[2], 10);
      day = parseInt(m[3], 10);
      if (m[4] !== undefined) hour = parseInt(m[4], 10);
      if (m[5] !== undefined) min = parseInt(m[5], 10);
      if (m[6] !== undefined) sec = parseInt(m[6], 10);
    } else {
      // DD-MM-YYYY HH:mm:ss fallback
      var m2 = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
      if (m2) {
        day = parseInt(m2[1], 10);
        month = parseInt(m2[2], 10);
        year = parseInt(m2[3], 10);
        if (m2[4] !== undefined) hour = parseInt(m2[4], 10);
        if (m2[5] !== undefined) min = parseInt(m2[5], 10);
        if (m2[6] !== undefined) sec = parseInt(m2[6], 10);
      } else {
        var parsed = new Date(s);
        if (isNaN(parsed.getTime())) return null;
        year = parsed.getFullYear();
        month = parsed.getMonth() + 1;
        day = parsed.getDate();
        hour = parsed.getHours();
        min = parsed.getMinutes();
        sec = parsed.getSeconds();
      }
    }

    var date = new Date(year, month - 1, day, hour, min, sec);
    if (isNaN(date.getTime())) return null;

    var dateKey = year + '-' + pad2(month) + '-' + pad2(day);
    var isoLocal = dateKey + 'T' + pad2(hour) + ':' + pad2(min) + ':' + pad2(sec);
    var displayDate = pad2(day) + ' ' + MONTH_NAMES[date.getMonth()] + ' ' + year;
    var displayShortDate = pad2(day) + ' ' + MONTH_NAMES[date.getMonth()];
    var h12 = hour % 12 || 12;
    var ampm = hour >= 12 ? 'PM' : 'AM';
    var displayTime = pad2(hour) + ':' + pad2(min) + ':' + pad2(sec);
    var displayTime12 = h12 + ':' + pad2(min) + ' ' + ampm;

    return {
      timestamp: date.getTime(),
      dateKey: dateKey,
      isoLocal: isoLocal,
      year: year,
      month: month,
      day: day,
      hour: hour,
      minute: min,
      second: sec,
      weekday: date.getDay(),
      weekdayName: WEEKDAY_NAMES[date.getDay()],
      displayDate: displayDate,
      displayShortDate: displayShortDate,
      displayTime: displayTime,
      displayTime12: displayTime12,
      displayDateTime: displayDate + ', ' + displayTime
    };
  }

  function normalizeDirection(raw) {
    var s = String(raw || '').trim().toLowerCase();
    if (!s) return 'Unknown';
    if (s === 'received' || s === 'incoming' || s === 'inbox' || s === 'in' || s === 'recv') return 'Received';
    if (s === 'sent' || s === 'outgoing' || s === 'outbox' || s === 'out') return 'Sent';
    if (s === 'draft') return 'Draft';
    if (s === 'failed') return 'Failed';
    return raw.trim();
  }

  function normalizePhone(raw) {
    var s = String(raw || '').trim();
    if (!s) return { canonical: 'unknown', display: 'Unknown', isAlpha: false, digits: '' };

    // Alphanumeric sender IDs like VM-JIOINF, AD-HDFCBK
    if (/[A-Za-z]/.test(s)) {
      var cleanAlpha = s.toUpperCase().replace(/\s+/g, '');
      return { canonical: 'alpha:' + cleanAlpha, display: s, isAlpha: true, digits: '' };
    }

    var digits = s.replace(/\D/g, '');
    if (!digits) return { canonical: 'unknown', display: s, isAlpha: false, digits: '' };

    // Strip leading international 00 prefix if present
    if (digits.indexOf('00') === 0 && digits.length > 11) {
      digits = digits.slice(2);
    }

    var display = s;
    if (digits.length === 12 && digits.indexOf('91') === 0) {
      display = '+91 ' + digits.slice(2, 7) + ' ' + digits.slice(7);
    } else if (digits.length === 11 && digits.indexOf('1') === 0) {
      display = '+1 (' + digits.slice(1, 4) + ') ' + digits.slice(4, 7) + '-' + digits.slice(7);
    } else if (digits.length === 10) {
      display = digits.slice(0, 5) + ' ' + digits.slice(5);
    } else if (digits.length > 10) {
      display = '+' + digits;
    }

    return {
      canonical: digits,
      display: display,
      isAlpha: false,
      digits: digits
    };
  }

  /**
   * Detects carrier-generated missed-call alert SMS (Jio, Airtel, Vi, BSNL, generic).
   */
  function parseCarrierAlert(content) {
    var text = String(content || '').trim();
    if (!text) return null;

    // Jio/Airtel/Vi format: "Dear Customer, You have 3 missed calls from +91..." OR "You have a missed call from +91..."
    var jioMatch = text.match(
      /you\s+have\s+(\d+|an?)\s+missed\s+calls?\s+from\s+([+\d][\d\s-]{5,})[\s.]*(?:the\s+last\s+missed\s+call\s+was\s+at\s+([\d:]+\s*[APap][Mm])\s+on\s+([\dA-Za-z/-]+))?(?:[\s.]*thank\s*you,?\s*team\s+([A-Za-z0-9 ]+?)\.?)?$/i
    );

    if (jioMatch) {
      var carrier = jioMatch[5] ? jioMatch[5].trim() : detectCarrierName(text);
      var fromRaw = jioMatch[2].trim().replace(/[.,]+$/, '');
      var countToken = jioMatch[1].toLowerCase();
      var parsedCount = (countToken === 'a' || countToken === 'an') ? 1 : (parseInt(countToken, 10) || 1);
      return {
        isAlert: true,
        kind: 'missed_call',
        carrier: carrier || 'Carrier',
        count: parsedCount,
        fromNumber: fromRaw,
        normalizedFrom: normalizePhone(fromRaw).canonical,
        lastCallTime: jioMatch[3] ? jioMatch[3].trim() : null,
        lastCallDate: jioMatch[4] ? jioMatch[4].trim() : null
      };
    }

    // Generic missed-call alert
    var genericMatch = text.match(/(\d+|an?)\s+missed\s+calls?\s+from\s+([+\d][\d\s-]{5,})/i);
    if (genericMatch && /dear\s+customer|team\s+(jio|airtel|vi|bsnl|vodafone|idea)|missed\s+call\s+alert/i.test(text)) {
      var fromGen = genericMatch[2].trim().replace(/[.,]+$/, '');
      var gToken = genericMatch[1].toLowerCase();
      var gCount = (gToken === 'a' || gToken === 'an') ? 1 : (parseInt(gToken, 10) || 1);
      return {
        isAlert: true,
        kind: 'missed_call',
        carrier: detectCarrierName(text) || 'Carrier',
        count: gCount,
        fromNumber: fromGen,
        normalizedFrom: normalizePhone(fromGen).canonical,
        lastCallTime: null,
        lastCallDate: null
      };
    }

    return null;
  }

  function detectCarrierName(text) {
    if (/\bjio\b/i.test(text)) return 'Jio';
    if (/\bairtel\b/i.test(text)) return 'Airtel';
    if (/\bvodafone\b|\bidea\b|\bvi\b/i.test(text)) return 'Vi';
    if (/\bbsnl\b/i.test(text)) return 'BSNL';
    if (/\bmtnl\b/i.test(text)) return 'MTNL';
    return null;
  }

  function computeDedupeKey(msg) {
    return [
      msg.isoLocal || msg.rawDateTime,
      msg.direction,
      msg.phoneNormalized,
      msg.type,
      msg.content
    ].join('\u001F');
  }

  /**
   * Aligns 10-digit local numbers with a uniquely matching country-coded number
   * (e.g. "9876543210" merges with "919876543210" when unambiguous).
   */
  function reconcileShortPhones(messages) {
    var suffixMap = {};
    messages.forEach(function (m) {
      if (m.phoneIsAlpha) return;
      if (m.phoneDigits && m.phoneDigits.length > 10) {
        var tail = m.phoneDigits.slice(-10);
        if (!suffixMap[tail]) suffixMap[tail] = {};
        suffixMap[tail][m.phoneNormalized] = m.phoneDisplay;
      }
    });

    messages.forEach(function (m) {
      if (m.phoneIsAlpha) return;
      if (m.phoneDigits && m.phoneDigits.length === 10) {
        var candidates = suffixMap[m.phoneDigits];
        if (candidates) {
          var keys = Object.keys(candidates);
          if (keys.length === 1) {
            m.phoneNormalized = keys[0];
            m.phoneDisplay = candidates[keys[0]];
          }
        }
      }
    });
  }

  /**
   * Parses an SMS Exporter CSV string into normalized message records + metadata.
   */
  function parseSmsCsv(csvText, options) {
    options = options || {};
    var fileName = options.fileName || 'export.csv';
    var normalizePhones = options.normalizePhones !== false;

    var parsed = parseCsvRecords(csvText);
    var records = parsed.records;
    var warnings = parsed.warnings.slice();

    if (!records.length) {
      throw new Error('The file "' + fileName + '" appears to be empty.');
    }

    var headerInfo = detectHeaderRecord(records);
    if (!headerInfo) {
      throw new Error(
        'Could not locate SMS CSV headers in "' + fileName + '". Expected columns such as DateTime, Direction, Contact, Phone, Content, Type.'
      );
    }

    var preamble = parsePreamble(records, headerInfo.index);
    var map = headerInfo.mapping;
    var messages = [];
    var rowCounter = 0;
    var invalidDateCount = 0;
    var shortRowCount = 0;

    for (var i = headerInfo.index + 1; i < records.length; i++) {
      var rec = records[i];
      var f = rec.fields;
      if (f.length < 2 && (!f[0] || !f[0].trim())) continue;

      if (f.length < headerInfo.headers.length) {
        shortRowCount++;
      }

      var rawDateTime = map.datetime !== undefined ? (f[map.datetime] || '') : '';
      var rawDirection = map.direction !== undefined ? (f[map.direction] || '') : '';
      var rawContact = map.contact !== undefined ? (f[map.contact] || '') : '';
      var rawPhone = map.phone !== undefined ? (f[map.phone] || '') : '';
      var rawContent = map.content !== undefined ? (f[map.content] || '') : '';
      var rawType = map.type !== undefined ? (f[map.type] || '') : 'SMS';

      var dt = parseDateTime(rawDateTime);
      if (!dt) invalidDateCount++;

      var phoneInfo = normalizePhone(rawPhone);
      var alert = parseCarrierAlert(rawContent);
      var direction = normalizeDirection(rawDirection);
      var contactClean = rawContact.trim();
      var typeClean = (rawType || 'SMS').trim().toUpperCase();

      rowCounter++;
      var msg = {
        id: 'm' + rowCounter,
        sourceIndex: rowCounter,
        sourceFile: fileName,
        sourceLine: rec.line,
        rawDateTime: rawDateTime.trim(),
        timestamp: dt ? dt.timestamp : null,
        isoLocal: dt ? dt.isoLocal : rawDateTime.trim(),
        dateKey: dt ? dt.dateKey : 'unknown',
        year: dt ? dt.year : null,
        month: dt ? dt.month : null,
        day: dt ? dt.day : null,
        hour: dt ? dt.hour : null,
        minute: dt ? dt.minute : null,
        second: dt ? dt.second : null,
        weekday: dt ? dt.weekday : null,
        weekdayName: dt ? dt.weekdayName : '',
        displayDate: dt ? dt.displayDate : rawDateTime.trim(),
        displayShortDate: dt ? dt.displayShortDate : '',
        displayTime: dt ? dt.displayTime : '',
        displayTime12: dt ? dt.displayTime12 : '',
        displayDateTime: dt ? dt.displayDateTime : rawDateTime.trim(),
        direction: direction,
        contact: contactClean,
        rawPhone: rawPhone.trim(),
        phoneNormalized: normalizePhones ? phoneInfo.canonical : (rawPhone.trim() || 'unknown'),
        phoneDisplay: normalizePhones ? phoneInfo.display : (rawPhone.trim() || 'Unknown'),
        phoneDigits: phoneInfo.digits,
        phoneIsAlpha: phoneInfo.isAlpha,
        content: rawContent,
        type: typeClean,
        isAlert: Boolean(alert),
        alert: alert,
        isMultiline: rawContent.indexOf('\n') !== -1,
        charCount: rawContent.length,
        lineCount: rawContent.length ? rawContent.split('\n').length : 0,
        wordCount: countWords(rawContent),
        threadKey: '',
        threadLabel: '',
        dedupeKey: ''
      };

      messages.push(msg);
    }

    if (normalizePhones) {
      reconcileShortPhones(messages);
    }

    // Build unified thread labels (preferring most common non-empty contact name per normalized phone)
    var labelCounts = {};
    messages.forEach(function (m) {
      var key = m.phoneNormalized !== 'unknown'
        ? m.phoneNormalized
        : (m.contact ? 'contact:' + m.contact.toLowerCase() : 'unknown');
      m.threadKey = key;
      if (!labelCounts[key]) labelCounts[key] = {};
      if (m.contact) {
        labelCounts[key][m.contact] = (labelCounts[key][m.contact] || 0) + 1;
      }
    });

    var bestLabel = {};
    Object.keys(labelCounts).forEach(function (key) {
      var entries = Object.keys(labelCounts[key]);
      if (entries.length) {
        entries.sort(function (a, b) {
          return labelCounts[key][b] - labelCounts[key][a];
        });
        bestLabel[key] = entries[0];
      }
    });

    messages.forEach(function (m) {
      m.threadLabel = bestLabel[m.threadKey] || m.contact || m.phoneDisplay || 'Unknown';
      m.dedupeKey = computeDedupeKey(m);
    });

    // Stable chronological sort preserving original source order for identical timestamps
    messages.sort(function (a, b) {
      var ta = a.timestamp !== null ? a.timestamp : Infinity;
      var tb = b.timestamp !== null ? b.timestamp : Infinity;
      if (ta !== tb) return ta - tb;
      return a.sourceIndex - b.sourceIndex;
    });

    // Reassign sequential display index after sorting
    messages.forEach(function (m, idx) {
      m.index = idx + 1;
      m.id = 'msg-' + m.index + '-' + m.sourceLine;
    });

    if (invalidDateCount > 0) {
      warnings.push(invalidDateCount + ' row(s) had unparseable timestamps.');
    }
    if (shortRowCount > 0) {
      warnings.push(shortRowCount + ' row(s) had fewer columns than the header.');
    }

    return {
      fileName: fileName,
      preamble: preamble,
      headers: headerInfo.headers,
      headerLine: records[headerInfo.index].line,
      messages: messages,
      warnings: warnings,
      totalRows: messages.length,
      byteSize: String(csvText || '').length
    };
  }

  function countWords(text) {
    var trimmed = String(text || '').trim();
    if (!trimmed) return 0;
    return trimmed.split(/\s+/).length;
  }

  /**
   * Merges multiple parsed datasets and deduplicates exact duplicate rows.
   */
  function mergeParsedDatasets(existingMessages, incomingMessages) {
    var seen = {};
    var merged = [];
    var duplicates = 0;

    existingMessages.forEach(function (m) {
      var key = m.dedupeKey || computeDedupeKey(m);
      seen[key] = true;
      merged.push(m);
    });

    incomingMessages.forEach(function (m) {
      var key = m.dedupeKey || computeDedupeKey(m);
      if (seen[key]) {
        duplicates++;
      } else {
        seen[key] = true;
        merged.push(m);
      }
    });

    reconcileShortPhones(merged);

    // Recompute thread labels across merged set
    var labelCounts = {};
    merged.forEach(function (m) {
      var key = m.phoneNormalized !== 'unknown'
        ? m.phoneNormalized
        : (m.contact ? 'contact:' + m.contact.toLowerCase() : 'unknown');
      m.threadKey = key;
      if (!labelCounts[key]) labelCounts[key] = {};
      if (m.contact) labelCounts[key][m.contact] = (labelCounts[key][m.contact] || 0) + 1;
    });

    var bestLabel = {};
    Object.keys(labelCounts).forEach(function (key) {
      var entries = Object.keys(labelCounts[key]);
      if (entries.length) {
        entries.sort(function (a, b) { return labelCounts[key][b] - labelCounts[key][a]; });
        bestLabel[key] = entries[0];
      }
    });

    merged.forEach(function (m) {
      m.threadLabel = bestLabel[m.threadKey] || m.contact || m.phoneDisplay || 'Unknown';
    });

    merged.sort(function (a, b) {
      var ta = a.timestamp !== null ? a.timestamp : Infinity;
      var tb = b.timestamp !== null ? b.timestamp : Infinity;
      if (ta !== tb) return ta - tb;
      if (a.sourceFile !== b.sourceFile) return a.sourceFile.localeCompare(b.sourceFile);
      return a.sourceIndex - b.sourceIndex;
    });

    merged.forEach(function (m, idx) {
      m.index = idx + 1;
      m.id = 'msg-' + m.index + '-' + m.sourceLine;
    });

    return { messages: merged, duplicatesSkipped: duplicates };
  }

  /**
   * Computes SHA-256 hex digest using Web Crypto API with a pure-JS fallback
   * so checksums work even over file:// origins where SubtleCrypto may be unavailable.
   */
  function sha256Hex(text) {
    var str = String(text || '');
    if (
      typeof crypto !== 'undefined' &&
      crypto.subtle &&
      typeof TextEncoder !== 'undefined'
    ) {
      try {
        var bytes = new TextEncoder().encode(str);
        return crypto.subtle.digest('SHA-256', bytes).then(function (buf) {
          var arr = new Uint8Array(buf);
          var hex = '';
          for (var i = 0; i < arr.length; i++) {
            hex += (arr[i] < 16 ? '0' : '') + arr[i].toString(16);
          }
          return hex;
        }).catch(function () {
          return sha256Fallback(str);
        });
      } catch (_err) {
        return Promise.resolve(sha256Fallback(str));
      }
    }
    return Promise.resolve(sha256Fallback(str));
  }

  function sha256Fallback(str) {
    function utf8Bytes(s) {
      var out = [];
      for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        if (c < 0x80) out.push(c);
        else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
        else if (c < 0xd800 || c >= 0xe000) {
          out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
        } else {
          i++;
          c = 0x10000 + (((c & 0x3ff) << 10) | (s.charCodeAt(i) & 0x3ff));
          out.push(
            0xf0 | (c >> 18),
            0x80 | ((c >> 12) & 0x3f),
            0x80 | ((c >> 6) & 0x3f),
            0x80 | (c & 0x3f)
          );
        }
      }
      return out;
    }

    function rr(v, n) { return (v >>> n) | (v << (32 - n)); }

    var K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];

    var bytes = utf8Bytes(str);
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while ((bytes.length % 64) !== 56) bytes.push(0);
    var hi = Math.floor(bitLen / 0x100000000);
    var lo = bitLen >>> 0;
    bytes.push((hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff);
    bytes.push((lo >>> 24) & 0xff, (lo >>> 16) & 0xff, (lo >>> 8) & 0xff, lo & 0xff);

    var h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    var h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    var w = new Array(64);

    for (var i = 0; i < bytes.length; i += 64) {
      for (var t = 0; t < 16; t++) {
        w[t] = (bytes[i + t * 4] << 24) | (bytes[i + t * 4 + 1] << 16) |
               (bytes[i + t * 4 + 2] << 8) | bytes[i + t * 4 + 3];
      }
      for (var t2 = 16; t2 < 64; t2++) {
        var s0 = rr(w[t2 - 15], 7) ^ rr(w[t2 - 15], 18) ^ (w[t2 - 15] >>> 3);
        var s1 = rr(w[t2 - 2], 17) ^ rr(w[t2 - 2], 19) ^ (w[t2 - 2] >>> 10);
        w[t2] = (w[t2 - 16] + s0 + w[t2 - 7] + s1) | 0;
      }

      var a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (var j = 0; j < 64; j++) {
        var S1 = rr(e, 6) ^ rr(e, 11) ^ rr(e, 25);
        var ch = (e & f) ^ ((~e) & g);
        var temp1 = (h + S1 + ch + K[j] + w[j]) | 0;
        var S0 = rr(a, 2) ^ rr(a, 13) ^ rr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + temp1) | 0;
        d = c; c = b; b = a; a = (temp1 + temp2) | 0;
      }

      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
      h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
    }

    return [h0, h1, h2, h3, h4, h5, h6, h7].map(function (v) {
      return ('00000000' + (v >>> 0).toString(16)).slice(-8);
    }).join('');
  }

  function csvCell(value) {
    var s = String(value === null || value === undefined ? '' : value);
    if (/[",\n\r]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function escapeHtml(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function exportToCsv(messages, options) {
    options = options || {};
    var notesMap = options.notesMap || {};
    var categoryLookup = options.categoryLookup || {};
    var maskFn = options.maskFn || function (s) { return s; };
    var maskPhoneFn = options.maskPhoneFn || function (s) { return s; };
    var maskNameFn = options.maskNameFn || function (s) { return s; };

    var headers = [
      'Index', 'DateTime', 'Direction', 'Contact', 'Phone', 'RawPhone',
      'Type', 'IsCarrierAlert', 'MissedCallCount', 'Categories', 'Bookmarked', 'Tags', 'Note', 'Content'
    ];
    var rows = [headers.map(csvCell).join(',')];

    messages.forEach(function (m) {
      var ann = notesMap[m.dedupeKey] || {};
      var cats = (categoryLookup[m.id] || []).map(function (c) { return c.label; }).join('; ');
      rows.push([
        m.index,
        m.isoLocal.replace('T', ' '),
        m.direction,
        maskNameFn(m.threadLabel),
        maskPhoneFn(m.phoneDisplay),
        maskPhoneFn(m.rawPhone),
        m.type,
        m.isAlert ? 'Yes' : 'No',
        m.alert ? m.alert.count : '',
        cats,
        ann.bookmarked ? 'Yes' : 'No',
        (ann.tags || []).join('; '),
        ann.note || '',
        maskFn(m.content)
      ].map(csvCell).join(','));
    });

    return '\uFEFF' + rows.join('\r\n');
  }

  function exportToJson(messages, meta, options) {
    options = options || {};
    var notesMap = options.notesMap || {};
    var analysisLookup = options.analysisLookup || {};
    var maskFn = options.maskFn || function (s) { return s; };
    var maskPhoneFn = options.maskPhoneFn || function (s) { return s; };
    var maskNameFn = options.maskNameFn || function (s) { return s; };

    var payload = {
      exportedBy: 'SMSExportAnalyzer',
      generatedAt: new Date().toISOString(),
      source: meta || {},
      count: messages.length,
      messages: messages.map(function (m) {
        var ann = notesMap[m.dedupeKey] || {};
        var detail = analysisLookup[m.id] || {};
        return {
          index: m.index,
          sourceFile: m.sourceFile,
          sourceLine: m.sourceLine,
          dateTime: m.isoLocal.replace('T', ' '),
          direction: m.direction,
          contact: maskNameFn(m.threadLabel),
          phone: maskPhoneFn(m.phoneDisplay),
          rawPhone: maskPhoneFn(m.rawPhone),
          type: m.type,
          isCarrierAlert: m.isAlert,
          alert: m.alert,
          content: maskFn(m.content),
          categories: detail.categories || [],
          entities: detail.entities || {},
          bookmarked: Boolean(ann.bookmarked),
          tags: ann.tags || [],
          note: ann.note || ''
        };
      })
    };
    return JSON.stringify(payload, null, 2);
  }

  function exportToStandaloneHtml(messages, meta, options) {
    options = options || {};
    var title = options.title || 'SMS Transcript Report';
    var notesMap = options.notesMap || {};
    var categoryLookup = options.categoryLookup || {};
    var maskFn = options.maskFn || function (s) { return s; };
    var maskPhoneFn = options.maskPhoneFn || function (s) { return s; };
    var maskNameFn = options.maskNameFn || function (s) { return s; };
    var filterSummary = options.filterSummary || 'All messages';

    var bodyRows = messages.map(function (m) {
      var ann = notesMap[m.dedupeKey] || {};
      var cats = categoryLookup[m.id] || [];
      var catHtml = cats.map(function (c) {
        return '<span class="badge">' + escapeHtml(c.label) + '</span>';
      }).join(' ');
      var tagHtml = (ann.tags || []).map(function (t) {
        return '<span class="tag">#' + escapeHtml(t) + '</span>';
      }).join(' ');
      var noteHtml = ann.note
        ? '<div class="note"><strong>Note:</strong> ' + escapeHtml(ann.note) + '</div>'
        : '';
      var dirClass = m.isAlert ? 'alert' : (m.direction === 'Sent' ? 'sent' : 'received');
      var star = ann.bookmarked ? '&#9733; ' : '';

      return (
        '<tr class="' + dirClass + '">' +
          '<td class="idx">' + star + '#' + m.index + '</td>' +
          '<td class="dt">' + escapeHtml(m.displayDate) + '<br><span class="time">' + escapeHtml(m.displayTime) + '</span></td>' +
          '<td class="dir">' + escapeHtml(m.isAlert ? 'Carrier Alert' : m.direction) +
            '<div class="sub">' + escapeHtml(maskNameFn(m.threadLabel)) + '</div>' +
            '<div class="sub mono">' + escapeHtml(maskPhoneFn(m.phoneDisplay)) + '</div></td>' +
          '<td class="content"><div class="text">' + escapeHtml(maskFn(m.content)).replace(/\n/g, '<br>') + '</div>' +
            ((catHtml || tagHtml) ? '<div class="chips">' + catHtml + ' ' + tagHtml + '</div>' : '') +
            noteHtml +
          '</td>' +
        '</tr>'
      );
    }).join('\n');

    return '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>' + escapeHtml(title) + '</title>\n' +
      '<style>' +
      'body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif;color:#0f172a;background:#fff;margin:0;padding:28px;line-height:1.45;}' +
      'h1{font-size:20px;margin:0 0 6px;}' +
      '.meta{font-size:12px;color:#475569;margin-bottom:20px;border-bottom:1px solid #e2e8f0;padding-bottom:14px;}' +
      '.meta div{margin:3px 0;} .mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;}' +
      'table{width:100%;border-collapse:collapse;font-size:12.5px;}' +
      'th{text-align:left;background:#f8fafc;border-bottom:2px solid #cbd5e1;padding:8px 10px;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#475569;}' +
      'td{vertical-align:top;padding:9px 10px;border-bottom:1px solid #e2e8f0;}' +
      'tr.alert td{background:#fffbeb;} tr.sent td.dir{color:#3730a3;font-weight:600;} tr.received td.dir{color:#0f172a;font-weight:600;}' +
      '.idx{width:54px;color:#64748b;font-family:ui-monospace,monospace;font-size:11px;white-space:nowrap;}' +
      '.dt{width:118px;white-space:nowrap;} .time{color:#64748b;font-family:ui-monospace,monospace;font-size:11px;}' +
      '.dir{width:165px;} .sub{font-weight:400;color:#64748b;font-size:11px;margin-top:2px;}' +
      '.text{white-space:normal;word-break:break-word;} .chips{margin-top:6px;display:flex;flex-wrap:wrap;gap:4px;}' +
      '.badge{background:#f1f5f9;border:1px solid #cbd5e1;border-radius:999px;padding:1px 7px;font-size:10px;color:#334155;}' +
      '.tag{background:#eef2ff;border:1px solid #c7d2fe;border-radius:999px;padding:1px 7px;font-size:10px;color:#3730a3;}' +
      '.note{margin-top:6px;padding:6px 8px;background:#f8fafc;border-left:3px solid #6366f1;font-size:11.5px;color:#334155;}' +
      '@media print{body{padding:12px;} tr{page-break-inside:avoid;}}' +
      '</style>\n</head>\n<body>\n' +
      '<h1>' + escapeHtml(title) + '</h1>' +
      '<div class="meta">' +
        '<div><strong>Generated:</strong> ' + escapeHtml(new Date().toLocaleString()) + ' | <strong>Messages:</strong> ' + messages.length + ' | <strong>Filter:</strong> ' + escapeHtml(filterSummary) + '</div>' +
        (meta && meta.fileNames ? '<div><strong>Source file(s):</strong> ' + escapeHtml(meta.fileNames.join(', ')) + '</div>' : '') +
        (meta && meta.exportedAt ? '<div><strong>Original export timestamp:</strong> ' + escapeHtml(meta.exportedAt) + '</div>' : '') +
        (meta && meta.sha256 ? '<div><strong>Source SHA-256:</strong> <span class="mono">' + escapeHtml(meta.sha256) + '</span></div>' : '') +
      '</div>' +
      '<table><thead><tr><th>#</th><th>Date / Time</th><th>Direction &amp; Contact</th><th>Message Content</th></tr></thead><tbody>' +
      bodyRows +
      '</tbody></table></body></html>';
  }

  root.SMSParser = {
    parseCsvRecords: parseCsvRecords,
    parseSmsCsv: parseSmsCsv,
    mergeParsedDatasets: mergeParsedDatasets,
    parseDateTime: parseDateTime,
    normalizePhone: normalizePhone,
    parseCarrierAlert: parseCarrierAlert,
    computeDedupeKey: computeDedupeKey,
    sha256Hex: sha256Hex,
    exportToCsv: exportToCsv,
    exportToJson: exportToJson,
    exportToStandaloneHtml: exportToStandaloneHtml,
    escapeHtml: escapeHtml
  };
})(typeof window !== 'undefined' ? window : globalThis);
