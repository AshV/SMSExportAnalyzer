'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

require('../src/parser.js');
require('../src/analyzer.js');

const P = globalThis.SMSParser;
const A = globalThis.SMSAnalyzer;

const demoPath = path.join(__dirname, '..', 'examples', 'demo_sms_export.csv');
const demoCsv = fs.readFileSync(demoPath, 'utf8');

async function runTests() {
  // 1. Parse demo CSV with preamble, blank lines, emoji, multiline quotes, escaped quotes
  const parsed = P.parseSmsCsv(demoCsv, { fileName: 'demo_sms_export.csv' });
  assert.strictEqual(parsed.preamble.exportedAt, '2026-12-16 19:52', 'Should extract export timestamp');
  assert.strictEqual(parsed.preamble.sourceApp, 'SMS Exporter android app', 'Should extract source app');
  assert.strictEqual(parsed.preamble.sourceUrl, 'https://smartpositive.com/sms-exporter', 'Should extract source URL');
  assert.strictEqual(parsed.messages.length, 25, 'Should parse all 25 demo messages');
  assert.strictEqual(parsed.warnings.length, 0, 'Demo CSV should parse with zero warnings');

  // 2. Verify emoji contact preservation & phone normalization merging 91... with +91...
  const mayaMsgs = parsed.messages.filter(m => m.threadLabel === 'Maya ✦');
  assert.strictEqual(mayaMsgs.length, 20, 'Should merge Maya ✦ 91... and +91... rows into one thread');
  const rohanMsgs = parsed.messages.filter(m => m.threadLabel === 'Rohan');
  assert.strictEqual(rohanMsgs.length, 5, 'Should merge Rohan 91... and +91... rows into one thread');

  // Check raw phone preservation
  const rawPhones = new Set(mayaMsgs.map(m => m.rawPhone));
  assert.ok(rawPhones.has('919876543210') && rawPhones.has('+919876543210'), 'Raw phone strings preserved');

  // 3. Verify multiline & escaped quotes
  const multiline = parsed.messages.find(m => m.index === 2);
  assert.strictEqual(multiline.isMultiline, true, 'Multiline message detected');
  assert.ok(multiline.content.includes('\n\nRental agreement'), 'Embedded blank line preserved verbatim');

  const escapedQuoteMsg = parsed.messages.find(m => m.content.includes('before-and-after'));
  assert.ok(escapedQuoteMsg.content.includes('"before-and-after"'), 'RFC-4180 escaped quotes unescaped cleanly');

  // 4. Verify carrier missed-call alerts (Jio)
  const alerts = parsed.messages.filter(m => m.isAlert);
  assert.strictEqual(alerts.length, 4, 'Should detect all 4 Jio missed-call alerts');
  assert.strictEqual(alerts[0].alert.carrier, 'Jio');
  assert.strictEqual(alerts[0].alert.count, 3);
  assert.strictEqual(alerts[0].alert.lastCallTime, '09:29 AM');
  assert.strictEqual(alerts[0].alert.lastCallDate, '09-May-2026');

  // 5. BOM + CRLF + trailing spaces + unclosed quote tolerance + alphanumeric sender
  const trickyCsv = '\uFEFF' + [
    'Exported on 2026-12-01 08:00 with SMS Exporter',
    '',
    'Type,Content,Phone,Contact,Direction,DateTime',
    'SMS,"Line 1, with comma\r\nLine 2",VM-JIOINF,Jio Alerts,Incoming,2026-12-01 09:00:00',
    'SMS,Unquoted plain text,9876543210,Local User,Outgoing,2026-12-01 09:01:00',
    'SMS,"Unclosed quote at EOF,919876543210,Local User,Received,2026-12-01 09:02:00'
  ].join('\r\n');
  const trickyParsed = P.parseSmsCsv(trickyCsv, { fileName: 'tricky.csv' });
  assert.strictEqual(trickyParsed.messages.length, 3, 'Should handle reordered columns, BOM, CRLF, EOF unclosed quote');
  assert.strictEqual(trickyParsed.messages[0].phoneIsAlpha, true, 'Alphanumeric sender ID preserved');
  assert.strictEqual(trickyParsed.messages[0].direction, 'Received', 'Incoming normalized to Received');
  assert.strictEqual(trickyParsed.messages[1].direction, 'Sent', 'Outgoing normalized to Sent');
  assert.ok(trickyParsed.warnings.length >= 1, 'Should warn on unclosed quote');

  // 6. Test 10-digit + 12-digit reconciliation
  const reconCsv = [
    'DateTime,Direction,Contact,Phone,Content,Type',
    '2026-01-01 10:00:00,Received,Sam,9876501234,Hello,SMS',
    '2026-01-01 10:01:00,Sent,Sam,+919876501234,Hi there,SMS'
  ].join('\n');
  const recon = P.parseSmsCsv(reconCsv);
  assert.strictEqual(recon.messages[0].threadKey, recon.messages[1].threadKey, '10-digit and +91 12-digit merged');

  // 7. Analyzer assertions
  const analysis = A.analyzeMessages(parsed.messages, { sessionGapMinutes: 60, burstMinCount: 5, burstWindowSeconds: 120 });
  assert.strictEqual(analysis.summary.totalRecords, 25);
  assert.strictEqual(analysis.summary.alertMessages, 4);
  assert.strictEqual(analysis.summary.textMessages, 21);
  assert.strictEqual(analysis.summary.missedCallsTotal, 11, '3+2+2+4 = 11 missed calls');
  assert.strictEqual(analysis.summary.urlCount, 1, 'Should extract 1 URL');
  assert.strictEqual(analysis.extracts.urls[0].domain, 'example.com');
  assert.ok(analysis.extracts.amounts.length >= 2, 'Should extract 1.5 lakh and ₹25000 / ₹24,800');
  assert.ok(analysis.summary.lateNightCount >= 4, 'Should detect late-night messages (00:00-05:00)');
  assert.ok(analysis.bursts.length >= 1, 'Should detect May 10 evening burst');
  assert.strictEqual(analysis.bursts[0].possibleBatchDelivery, true, 'Same-second cluster flagged as possible batch delivery');
  assert.ok(analysis.gaps.length >= 2, 'Should detect multi-day silence gaps');

  // Verify carrier alerts are excluded from thematic categories & word frequency
  alerts.forEach(al => {
    assert.strictEqual(analysis.messageMeta[al.id].categories.length, 0, 'Carrier alerts must not trigger signal categories');
  });
  assert.ok(!analysis.topWords.some(w => w.word === 'jio' || w.word === 'thankyou'), 'Carrier alert boilerplate excluded from top words');

  // Verify Hinglish + English category detection
  const legalHits = parsed.messages.filter(m => analysis.messageMeta[m.id].categories.some(c => c.id === 'legal'));
  assert.ok(legalHits.length >= 2, 'Should flag legal/notice/proof messages');

  // 8. Test merge & dedupe
  const dupMerge = P.mergeParsedDatasets(parsed.messages, parsed.messages.slice(0, 5));
  assert.strictEqual(dupMerge.duplicatesSkipped, 5, 'Should skip exact duplicates');
  assert.strictEqual(dupMerge.messages.length, 25);

  // 9. Test redaction maskers
  const maskers = A.buildMaskers({ maskPhones: true, maskNames: true, maskHostile: true });
  assert.ok(!maskers.maskPhone('+919876543210').includes('987654'), 'Phone digits masked');
  assert.strictEqual(maskers.maskName('Maya ✦'), 'Contact A', 'Contact name masked consistently');
  assert.strictEqual(maskers.maskName('Maya ✦'), 'Contact A', 'Same contact gets same alias');
  assert.ok(maskers.maskText('stupid move').includes('s•••••'), 'Hostile word masked');

  // 10. Test SHA-256 matches Node crypto (both WebCrypto and pure-JS fallback with Unicode emojis)
  const expectedHash = crypto.createHash('sha256').update(demoCsv, 'utf8').digest('hex');
  const gotHash = await P.sha256Hex(demoCsv);
  assert.strictEqual(gotHash, expectedHash, 'SHA-256 helper matches Node crypto');

  const emojiSample = 'Contact 💣 ₹1.5 lakh\nline2';
  const expectedEmojiHash = crypto.createHash('sha256').update(emojiSample, 'utf8').digest('hex');
  const origSubtle = globalThis.crypto ? globalThis.crypto.subtle : undefined;
  const origCryptoDesc = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
  const fallbackHash = await P.sha256Hex(emojiSample);
  if (origCryptoDesc) Object.defineProperty(globalThis, 'crypto', origCryptoDesc);
  else if (origSubtle) globalThis.crypto.subtle = origSubtle;
  assert.strictEqual(fallbackHash, expectedEmojiHash, 'Pure-JS SHA-256 fallback matches Node crypto on UTF-8 emoji + rupee symbol');

  // 12. Verify URL query params/paths do not create false-positive legalRefs or phone numbers
  const ent = A.extractEntities('See https://example.com/item/420/9876543210?ref=498a and call +919876500000 about 2kodi or 420');
  assert.strictEqual(ent.urls.length, 1, 'URL extracted cleanly');
  assert.strictEqual(ent.phones.length, 1, 'Only body phone extracted, not URL digits');
  assert.strictEqual(ent.phones[0], '+919876500000');
  assert.deepStrictEqual(ent.legalRefs, ['420'], 'Only body legal ref extracted, not URL ref=498a');
  assert.deepStrictEqual(ent.amounts, ['2kodi'], 'Compact Hinglish amount extracted');

  // 13. Verify demo-data.js stays in sync with examples/demo_sms_export.csv
  require('../src/demo-data.js');
  assert.strictEqual(globalThis.SMS_DEMO_CSV.trim(), demoCsv.trim(), 'src/demo-data.js matches examples/demo_sms_export.csv');

  // 11. Verify exports escape HTML/CSV properly
  const xssMsg = Object.assign({}, parsed.messages[0], {
    content: '<script>alert("xss")</script>, "quote"\nline2',
    isAlert: false,
    alert: null
  });
  const htmlOut = P.exportToStandaloneHtml([xssMsg], { sha256: expectedHash }, {});
  assert.ok(!htmlOut.includes('<script>alert'), 'HTML export must escape script tags');
  assert.ok(htmlOut.includes('&lt;script&gt;'), 'Escaped script tag present');
  const csvOut = P.exportToCsv([xssMsg], {});
  assert.ok(csvOut.startsWith('\uFEFF'), 'CSV export includes UTF-8 BOM for Excel');
  assert.ok(csvOut.includes('""quote""'), 'CSV export escapes embedded quotes');
  const jsonOut = JSON.parse(P.exportToJson([xssMsg], { sha256: expectedHash }, {}));
  assert.strictEqual(jsonOut.count, 1);

  // 14. Verify time-of-day breakdown sums cleanly & supports wrap-around Late Night windows
  const todSum = analysis.timeOfDay.reduce((s, t) => s + t.textCount, 0);
  assert.strictEqual(todSum, analysis.summary.textMessages, 'All 4 time-of-day buckets partition text messages with no gaps/overlap');
  assert.strictEqual(analysis.summary.lateNightLabel, '00–05');
  assert.ok(analysis.summary.peakTimeWindow, 'Peak time window computed');

  const wrapWindows = { lateNightStart: 23, morningStart: 6, afternoonStart: 12, eveningStart: 18 };
  assert.strictEqual(A.isValidTimeWindows(wrapWindows), true, 'Wrap-around 23→06 window valid');
  assert.strictEqual(A.isValidTimeWindows({ lateNightStart: 23, morningStart: 12, afternoonStart: 6, eveningStart: 18 }), false, 'Out-of-order cyclic window rejected');
  assert.strictEqual(A.isValidTimeWindows({ lateNightStart: 5, morningStart: 5, afternoonStart: 12, eveningStart: 18 }), false, 'Duplicate boundary rejected');
  assert.deepStrictEqual(A.normalizeTimeWindows({ lateNightStart: 99, morningStart: 5, afternoonStart: 12, eveningStart: 18 }), A.DEFAULT_TIME_WINDOWS, 'Invalid window falls back to defaults');

  const wrapAnalysis = A.analyzeMessages(parsed.messages, { timeWindows: wrapWindows });
  assert.strictEqual(wrapAnalysis.summary.lateNightLabel, '23–06');
  const msg2352 = parsed.messages.find(m => m.displayTime === '23:52:10');
  assert.strictEqual(wrapAnalysis.messageMeta[msg2352.id].isLateNight, true, '23:52 message classified as Late Night under 23–06 window');
  assert.strictEqual(analysis.messageMeta[msg2352.id].isLateNight, false, '23:52 message classified as Evening under default 00–05 window');
  assert.strictEqual(wrapAnalysis.summary.lateNightCount, analysis.summary.lateNightCount + 1, 'Late Night count increases by 1 with 23–06 window');

  // 15. Verify burst mode metadata & chronological numbering
  assert.ok(analysis.bursts.length >= 1, 'At least one burst detected');
  const b0 = analysis.bursts[0];
  assert.strictEqual(b0.number, 1, 'First chronological burst numbered #1');
  assert.ok(b0.startTime && b0.endTime && b0.timeOfDayLabel, 'Burst carries time window metadata');
  assert.strictEqual(b0.msgIds.length, b0.count, 'Burst msgIds matches burst count');
  assert.ok(Array.isArray(b0.contextBeforeIds) && Array.isArray(b0.contextAfterIds), 'Burst carries surrounding context IDs');
  assert.strictEqual(typeof b0.gapBeforeLabel, 'string', 'Burst carries gapBeforeLabel');
  assert.strictEqual(typeof b0.sameSecPairs, 'number', 'Burst carries sameSecPairs count');
  assert.strictEqual(typeof b0.oneSided, 'boolean', 'Burst carries oneSided flag');
  assert.ok(Array.isArray(b0.categories), 'Burst carries aggregated signal categories');
  assert.ok(analysis.summary.burstMessageCount >= b0.count, 'Summary burst message count populated');
  assert.ok(analysis.summary.peakBurst && analysis.summary.peakBurst.count === b0.count, 'Peak burst matches largest burst');
  assert.ok(analysis.daily.some(d => d.bursts >= 1 && d.burstMessages >= b0.count), 'Daily rows track burst count & messages');
  assert.ok(analysis.timeOfDay.some(t => t.burstCount >= 1), 'Time-of-day rows track burst count');
  b0.msgIds.forEach(mid => {
    assert.strictEqual(analysis.messageMeta[mid].inBurst, true);
    assert.strictEqual(analysis.messageMeta[mid].burstNumber, 1);
  });

  // 16. Singular missed-call alerts (Jio, Airtel, Sent direction) + embedded SPAM banner non-alert
  const alertEdgeCsv = [
    'Exported on 2026-12-16 10:00 with SMS Exporter android app https://smartpositive.com/sms-exporter',
    '',
    'Messages from 2026-01-01',
    '',
    'DateTime,Direction,Contact,Phone,Content,Type',
    '2026-02-01 10:00:00,Received,User A,+919800000001,"Dear Customer, You have a missed call from +919800000001. The last missed call was at 09:58 AM on 01-Feb-2026. Thankyou, Team Jio.",SMS',
    '2026-02-01 10:05:00,Sent,User A,+919800000001,"Dear Customer, You have an missed call from +919800000002. Thankyou, Team Airtel.",SMS',
    '2026-02-01 10:10:00,Received,User A,+919800000001,"Airtel Warning: SPAM | https://example.com/check please review this message",SMS'
  ].join('\n');
  const alertEdgeParsed = P.parseSmsCsv(alertEdgeCsv, { fileName: 'synthetic_alerts.csv' });
  assert.strictEqual(alertEdgeParsed.messages.length, 3, 'Multi-line preamble with Messages from parsed cleanly');
  assert.strictEqual(alertEdgeParsed.messages[0].isAlert, true, 'Singular "a missed call" Jio alert detected');
  assert.strictEqual(alertEdgeParsed.messages[0].alert.count, 1);
  assert.strictEqual(alertEdgeParsed.messages[0].alert.carrier, 'Jio');
  assert.strictEqual(alertEdgeParsed.messages[1].isAlert, true, 'Sent-direction singular Airtel alert detected');
  assert.strictEqual(alertEdgeParsed.messages[1].alert.count, 1);
  assert.strictEqual(alertEdgeParsed.messages[1].alert.carrier, 'Airtel');
  assert.strictEqual(alertEdgeParsed.messages[2].isAlert, false, 'Embedded SPAM warning with user content/URL must not be classified as missed-call alert');

  // 17. Upgraded profanity, slurs, abuse, threat, legal & false-positive guards (synthetic, neutral Received/Sent)
  assert.strictEqual(A.DEFAULT_CATEGORIES.length, 9, 'Default lexicon split into 9 categories');
  assert.ok(!A.DEFAULT_CATEGORIES.some(c => c.id === 'hostile'), 'Legacy hostile category replaced by profanity/slurs/abuse');
  const expectedCatIds = ['profanity', 'slurs', 'abuse', 'threat', 'legal', 'financial', 'accusation', 'family', 'constructive'];
  assert.deepStrictEqual(A.DEFAULT_CATEGORIES.map(c => c.id), expectedCatIds, 'Expected category IDs present');
  assert.strictEqual(new Set(A.DEFAULT_CATEGORIES.map(c => c.color)).size, 9, 'Every category has a unique badge color');

  const syntheticCsv = [
    'DateTime,Direction,Contact,Phone,Content,Type',
    '2026-03-01 11:00:00,Received,Alpha,+919800000011,"randi chutiya bsdk hrami raddio kothe",SMS',
    '2026-03-01 11:01:00,Sent,Alpha,+919800000011,"chamar hijda napunsak kutta dayan pagalpan",SMS',
    '2026-03-01 11:02:00,Received,Alpha,+919800000011,"ghatiya neech kamine besharam dogla 2kodi",SMS',
    '2026-03-01 11:03:00,Sent,Alpha,+919800000011,"baddua satyanash mar ja maarpit suicide dhamki",SMS',
    '2026-03-01 11:04:00,Received,Alpha,+919800000011,"Filed dv case under section 9 and 313, demanding 51 hazar and 3hzar or 50k",SMS',
    '2026-03-01 11:05:00,Sent,Alpha,+919800000011,"This random land update is sharp, please understand bail, dust, chakkar, bhadur and rs, before meeting.",SMS',
    '2026-03-01 11:06:00,Received,Alpha,+919800000011,"यह सही बात है और नहीं भी _________ &&@*#@",SMS'
  ].join('\n');
  const synthParsed = P.parseSmsCsv(syntheticCsv, { fileName: 'synthetic_lexicon.csv' });
  const synthAnalysis = A.analyzeMessages(synthParsed.messages);
  const catIdsFor = idx => synthAnalysis.messageMeta[synthParsed.messages[idx].id].categories.map(c => c.id);

  assert.ok(catIdsFor(0).includes('profanity'), 'Received explicit profanity and spelling variants detected');
  assert.ok(catIdsFor(1).includes('slurs'), 'Sent casteist/transphobic/animal/demonizing/ableist slurs detected');
  assert.ok(catIdsFor(2).includes('abuse'), 'Received personal insults and shaming detected');
  assert.ok(catIdsFor(3).includes('threat'), 'Sent curses, death wishes, violence, and self-harm mentions detected');
  assert.ok(catIdsFor(4).includes('legal'), 'Legal section 9 / 313 / dv case detected');
  assert.ok(catIdsFor(4).includes('financial'), 'Hinglish hazar / hzar financial terms detected');

  // False-positive guards
  const benignCats = catIdsFor(5);
  assert.ok(!benignCats.includes('profanity'), '"random" and "land" must not trigger profanity');
  assert.ok(!benignCats.includes('slurs'), '"bail" and "dust" must not trigger slurs');
  assert.ok(!benignCats.includes('abuse'), 'Benign English words must not trigger abuse');
  assert.ok(!benignCats.includes('threat'), '"sharp" must not trigger threat');
  assert.ok(benignCats.includes('constructive'), '"please" and "understand" still trigger constructive');

  // Redaction masking across profanity + slurs + abuse
  const synthMask = A.buildMaskers({ maskHostile: true });
  const maskedSample = synthMask.maskText('randi chamar ghatiya stupid');
  assert.ok(!/randi|chamar|ghatiya|stupid/i.test(maskedSample), 'Profanity, slurs, and abuse terms are masked');

  // Entity extraction for new legal refs and amounts (URL stripped)
  const synthEnt = A.extractEntities('Check https://example.com/section/9/51hazar?case=313 then section 9, 313, dv case, 51 hazar, 3hzar, 50k, 500 rupaye, rs,');
  assert.deepStrictEqual(synthEnt.legalRefs, ['section 9', '313', 'dv case'], 'New legal references extracted outside URLs');
  assert.deepStrictEqual(synthEnt.amounts, ['51 hazar', '3hzar', '50k', '500 rupaye'], 'New Hinglish & compact amounts extracted');

  // Devanagari tokenization + stopword & spam filtering
  const devTokens = A.tokenize('यह सही बात है और नहीं _________ &&@*#@');
  assert.ok(devTokens.includes('सही') && devTokens.includes('बात'), 'Devanagari words tokenized');
  assert.ok(!devTokens.some(t => t.includes('_') || t.includes('&')), 'Underscore and symbol spam ignored');
  assert.ok(synthAnalysis.topWords.some(w => w.word === 'सही' || w.word === 'बात'), 'Devanagari content words appear in topWords');
  assert.ok(!synthAnalysis.topWords.some(w => w.word === 'और' || w.word === 'नहीं'), 'Devanagari stopwords excluded');

  // 18. Verify directional Received vs Sent signal attribution, unique adverse counts, thread & burst splits
  const dirCsv = [
    'DateTime,Direction,Contact,Phone,Content,Type',
    '2026-04-01 10:00:00,Received,Beta,+919800000021,"randi kutta ghatiya",SMS',
    '2026-04-01 10:00:10,Received,Beta,+919800000021,"chutiya",SMS',
    '2026-04-01 10:00:20,Received,Beta,+919800000021,"hello there",SMS',
    '2026-04-01 10:00:30,Received,Beta,+919800000021,"okay fine",SMS',
    '2026-04-01 10:00:40,Sent,Beta,+919800000021,"pagal",SMS',
    '2026-04-01 10:00:50,Sent,Beta,+919800000021,"please stop",SMS'
  ].join('\n');
  const dirParsed = P.parseSmsCsv(dirCsv, { fileName: 'synthetic_dir.csv' });
  const dirAnalysis = A.analyzeMessages(dirParsed.messages, { burstMinCount: 5, burstWindowSeconds: 120 });
  const ds = dirAnalysis.directionalSummary;

  assert.strictEqual(ds.receivedText, 4);
  assert.strictEqual(ds.sentText, 2);
  // msg 0 hits profanity + slurs + abuse, msg 1 hits profanity => unique Received adverse msgs = 2 (NOT 4!)
  assert.strictEqual(ds.receivedAdverse, 2, 'Unique Received adverse messages must not double-count multi-category hits');
  assert.strictEqual(ds.sentAdverse, 1, 'Unique Sent adverse messages counted accurately');
  assert.strictEqual(ds.adverseTotal, 3);
  assert.strictEqual(ds.receivedAdversePct, 50, '2 of 4 Received = 50%');
  assert.strictEqual(ds.sentAdversePct, 50, '1 of 2 Sent = 50%');

  dirAnalysis.categories.forEach(c => {
    assert.strictEqual(c.received + c.sent + c.other, c.count, `Category ${c.id} directional counts sum to total`);
  });
  const profCat = dirAnalysis.categories.find(c => c.id === 'profanity');
  assert.strictEqual(profCat.received, 2);
  assert.strictEqual(profCat.sent, 0);
  assert.strictEqual(profCat.receivedShare, 100);
  assert.strictEqual(profCat.sentShare, 0);

  assert.strictEqual(dirAnalysis.threads[0].receivedAdverse, 2);
  assert.strictEqual(dirAnalysis.threads[0].sentAdverse, 1);
  assert.strictEqual(dirAnalysis.bursts.length, 1);
  assert.strictEqual(dirAnalysis.bursts[0].receivedAdverse, 2);
  assert.strictEqual(dirAnalysis.bursts[0].sentAdverse, 1);
  assert.strictEqual(dirAnalysis.bursts[0].isAdverse, true);

  console.log('PASS: All 18 parser, analyzer, directional split, lexicon, Devanagari, time-of-day, burst mode, security, redaction, and export test groups succeeded.');
}

runTests().catch(err => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
