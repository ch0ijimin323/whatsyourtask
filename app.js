'use strict';

// 흐름: collectInput(자료 모으기) → validate(입력 검사) → analyze(분석) → renderResult(결과 그리기)

const REPO_PATTERN = /^(?:https:\/\/github\.com\/)?([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/;

const EVIDENCE_LABELS = {
  commit: '근거: 커밋/PR',
  session: '근거: 대화 세션',
  guess: 'AI 추정',
};

const byId = (id) => document.getElementById(id);
let pendingSessions = Promise.resolve([]);
let submission = 0;
let waitingForSessions = false;

const TEXT_ROLE = /^(사용자|User|You|AI|Assistant|Claude|Cursor)(?=[:：*\s]|$)/i;
const CODE_FENCE = /^[ \t]*(`{3,}|~{3,})(.*)$/;
const TEXT_TIME = /\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?/;
const LEADING_TIME = new RegExp(
  '^(?:\\[(' + TEXT_TIME.source + ')\\]|(' + TEXT_TIME.source + '))(?=$|\\s|\\|)[ \\t]*(?:\\|[ \\t]*)?'
);
const SECRETS = new RegExp([
  /-----BEGIN ((?:[A-Z0-9]+ )*PRIVATE KEY)-----[\s\S]*?(?:-----END \1-----|$)/,
  /\bBearer\s+(?!of\s+[A-Z])(?:"[A-Z0-9._~+/-]+=*"|'[A-Z0-9._~+/-]+=*'|[A-Z0-9._~+/-]+=*)/,
  /(?:(?<![A-Z0-9])|(?<=\\[nrt]|%[A-F0-9]{2}))sk-[A-Z0-9_-]+/,
  /(?:gh[oprsu]_|github_pat_)[A-Z0-9_]+|AKIA[A-Z0-9]+|ASIA[A-Z0-9]{16}\b|xox[abp]-[A-Z0-9-]+/,
].map((pattern) => pattern.source).join('|'), 'gi');

function collectInput() {
  return {
    github: {
      repo: byId('repo').value.trim(),
      author: byId('author').value.trim(),
      since: byId('since').value, // 'YYYY-MM-DD' 또는 ''
      until: byId('until').value,
      token: byId('token').value.trim(),
    },
    files: Array.from(byId('files').files),
  };
}

// '소유자/저장소' 또는 GitHub 주소를 { owner, name }으로. 형식이 틀리면 null.
function parseRepo(text) {
  const match = REPO_PATTERN.exec(text);
  if (!match || match[2] === '.' || match[2] === '..') return null;
  return { owner: match[1], name: match[2] };
}

// 반환값: { 칸 이름: 안내 문구 }. 비어 있으면 통과.
function validate({ github, files }) {
  const errors = {};
  // 날짜를 일부만 입력하면 value는 ''이고 badInput만 켜진다.
  const badDate = (id) => byId(id).validity.badInput;
  const usesGithub = Object.values(github).some(Boolean) || badDate('since') || badDate('until');

  if (!usesGithub) {
    if (files.length === 0) {
      errors.github = 'GitHub 저장소 정보를 넣거나, 아래에서 대화 세션 파일을 골라 주세요.';
      errors.files = '대화 세션 파일을 고르거나, 위의 GitHub 칸을 채워 주세요.';
    }
    return errors;
  }

  if (!github.repo) errors.repo = '저장소 주소를 입력해 주세요.';
  else if (!parseRepo(github.repo)) errors.repo = 'https://github.com/소유자/저장소 또는 소유자/저장소 형식으로 입력해 주세요.';

  if (!github.author) errors.author = '작성자의 GitHub 아이디를 입력해 주세요.';

  for (const [key, name] of [['since', '시작일'], ['until', '종료일']]) {
    if (badDate(key)) errors[key] = `${name}의 연·월·일을 모두 올바르게 입력해 주세요.`;
    else if (!github[key]) errors[key] = `${name}을 선택해 주세요.`;
  }
  if (github.since && github.until && github.since > github.until) {
    errors.since = '시작일이 종료일보다 늦어요. 날짜를 확인해 주세요.';
  }
  return errors;
}

function showErrors(errors) {
  for (const key of ['repo', 'author', 'since', 'until', 'github', 'files']) {
    byId(`error-${key}`).textContent = errors[key] || '';
    const input = byId(key);
    if (input) input.setAttribute('aria-invalid', String(Boolean(errors[key])));
  }
}

// 이 단계에서는 입력과 무관한 가상의 결과를 돌려준다. 실제 분석은 이 함수를 바꿔서 붙인다.
// 반환 모양: { summary: [문자열], items: [{ title, files, commits, what, why, evidence: 'commit'|'session'|'guess' }] }
async function analyze(input) {
  return {
    summary: [
      '결제 화면에서 버튼을 두 번 누르면 두 번 결제될 수 있던 문제를 고쳤어요.',
      '로그인 기능의 속을 정리해서 앞으로 다른 로그인 방법을 붙이기 쉬워졌어요.',
      '결제가 실패하면 무엇을 하면 되는지 알려 주는 안내를 추가했어요.',
      '주문 목록이 뜨는 시간을 줄였어요.',
    ],
    items: [
      {
        title: '결제 버튼 중복 결제 버그 수정',
        files: ['src/checkout/PayButton.jsx', 'src/checkout/usePayment.js'],
        commits: ['a1b2c3d fix: 결제 요청 중 버튼 비활성화'],
        what: '결제 요청이 끝날 때까지 버튼을 잠그고, 요청마다 고유한 주문 키를 함께 보내게 짰어요.',
        why: '버튼 잠금만으로는 새로고침 뒤의 재요청을 막을 수 없어서, 서버가 같은 주문을 알아볼 수 있는 키를 더했어요.',
        evidence: 'commit',
      },
      {
        title: '로그인 로직 리팩터링',
        files: ['src/auth/authClient.js', 'src/auth/useSession.js', 'src/pages/Login.jsx'],
        commits: ['d4e5f6a refactor: 인증 호출을 authClient로 모음', 'b7c8d9e refactor: 세션 훅 분리'],
        what: '화면마다 흩어져 있던 인증 호출을 authClient 한 곳으로 모으고, 로그인 상태는 useSession 훅으로 읽게 했어요.',
        why: '소셜 로그인을 붙일 예정이라, 로그인 방법이 늘어도 화면 코드는 그대로 두려고 했어요.',
        evidence: 'session',
      },
      {
        title: '결제 실패 안내 추가',
        files: ['src/checkout/errorMessages.js'],
        commits: ['f0a1b2c feat: 결제 실패 사유별 안내'],
        what: '실패 코드를 사용자용 문장으로 바꾸는 표를 만들고, 표에 없는 코드는 기본 안내를 보여 줘요.',
        why: '결제사가 새 코드를 추가해도 빈 화면이 나오지 않게 하려는 것으로 보여요.',
        evidence: 'guess',
      },
      {
        title: '주문 목록 속도 개선',
        files: ['src/orders/OrderList.jsx'],
        commits: ['c3d4e5f perf: 주문 목록 20개씩 불러오기'],
        what: '전체 주문을 한 번에 받던 것을 20개씩 나눠 불러오게 바꿨어요.',
        why: '주문이 많은 계정에서 첫 화면이 늦게 뜨는 문제를 커밋 설명에서 언급했어요.',
        evidence: 'commit',
      },
    ],
  };
}

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function renderItem(item) {
  const card = el('article', undefined, 'card');
  const list = el('dl');
  const addRow = (term, value) => list.append(el('dt', term), el('dd', value));

  addRow('관련 파일', item.files.join(', ') || '없음');
  addRow('관련 커밋', item.commits.join(', ') || '없음');
  addRow('이렇게 짰다', item.what);
  addRow('이유', item.why);
  list.lastChild.append(' ', el('span', EVIDENCE_LABELS[item.evidence], `badge badge-${item.evidence}`));

  card.append(el('h4', item.title), list);
  return card;
}

function renderResult(data) {
  byId('summary-list').replaceChildren(...data.summary.map((line) => el('li', line)));
  byId('item-list').replaceChildren(...data.items.map(renderItem));
  byId('result').hidden = false;
}

async function handleSubmit(event) {
  event.preventDefault();
  const currentSubmission = ++submission;
  const input = collectInput();
  const errors = validate(input);
  waitingForSessions = false;
  byId('session-status').textContent = '';
  showErrors(errors);
  byId('result').hidden = true;
  if (Object.keys(errors).length > 0) {
    const first = errors.github ? byId('repo') : document.querySelector('[aria-invalid="true"]');
    first?.focus();
    return;
  }
  waitingForSessions = true;
  const files = await pendingSessions;
  if (currentSubmission !== submission) return;
  waitingForSessions = false;
  const sessions = files.flatMap(({ session }) => session ? [session] : []);
  const result = await analyze({ github: input.github, sessions });
  if (currentSubmission !== submission) return;
  renderResult(result);
  byId('result').scrollIntoView({ behavior: 'smooth' });
}

function sessionTime(value) {
  const date = new Date(typeof value === 'string' ? value : NaN);
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
}

function parseJsonlSession(lines) {
  const turns = [];
  const automaticCommand = /^<(?:command-(?:name|message|args)|local-command-(?:stdout|stderr|caveat))>/;
  const interruption = /^\[Request interrupted by user(?: for tool use)?\]$/;
  let brokenCount = 0;
  for (const line of lines) {
    if (!line.trim()) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      brokenCount++;
      continue;
    }
    if (entry?.type !== 'user' && entry?.type !== 'assistant') continue;
    if (entry.isMeta || entry.isCompactSummary || entry.isSidechain) continue;

    const content = entry.message?.content;
    let text = '';
    if (typeof content === 'string') text = content;
    else if (Array.isArray(content)) {
      text = content.filter((part) => part?.type === 'text' && typeof part.text === 'string')
        .map((part) => part.text).join('\n');
    }
    text = text.trim();
    if (!text) continue;
    if (entry.type === 'user' && (automaticCommand.test(text) || interruption.test(text))) continue;
    turns.push({ role: entry.type, text, time: sessionTime(entry.timestamp) });
  }
  return { turns, brokenCount };
}

function takeTextTime(line) {
  const match = LEADING_TIME.exec(line);
  if (!match) return { rest: line };
  const value = match[1] || match[2];
  const normalized = value.length === 10 ? value + 'T00:00:00' : value.replace(' ', 'T');
  const time = sessionTime(normalized);
  return time ? { time, rest: line.slice(match[0].length) } : { rest: line };
}

function textTurnStart(line, isHeading, sectionTime) {
  const bold = /^\*\*([^*]+)\*\*(.*)$/.exec(line);
  const label = TEXT_ROLE.exec(bold ? bold[1] : line);
  if (!label) return;

  let body = line.slice(label[0].length).trimStart();
  if (bold) {
    const afterLabel = bold[1].slice(label[0].length).trim();
    if (afterLabel && !/^[:：]$/.test(afterLabel)) return;
    body = afterLabel + bold[2].trimStart();
  }
  const hasColon = /^[:：]/.test(body);
  const after = takeTextTime(body.replace(/^[:：][ \t]*/, ''));
  if (!hasColon && !((bold || isHeading) && (!body || after.time))) return;
  return {
    role: /^(사용자|user|you)$/i.test(label[1]) ? 'user' : 'assistant',
    time: after.time || sectionTime,
    body: [after.rest],
  };
}

function closedFenceStarts(lines) {
  const starts = new Set();
  const closingWidths = new Map();
  // 닫힘 표시가 있는 울타리만 발화 분리를 멈춘다.
  for (let index = lines.length - 1; index >= 0; index--) {
    const marker = CODE_FENCE.exec(lines[index]);
    if (!marker) continue;
    const [, fence, suffix] = marker;
    const width = closingWidths.get(fence[0]) || 0;
    if (width >= fence.length) starts.add(index);
    if (!suffix.trim() && fence.length > width) closingWidths.set(fence[0], fence.length);
  }
  return starts;
}

function parseTextSession(lines) {
  const turns = [];
  const fenceStarts = closedFenceStarts(lines);
  let current;
  let sectionTime;
  let fence;

  function finishTurn() {
    if (!current) return;
    const { role, time, body } = current;
    const text = body.join('\n').trim();
    if (text) turns.push({ role, text, time });
    current = undefined;
  }

  for (const [index, line] of lines.entries()) {
    if (fence || fenceStarts.has(index)) {
      const marker = CODE_FENCE.exec(line);
      if (!fence) fence = marker[1];
      else if (marker && marker[1][0] === fence[0] &&
        marker[1].length >= fence.length && !marker[2].trim()) fence = undefined;
      current?.body.push(line);
      continue;
    }

    const before = takeTextTime(line.trim());
    const heading = /^#{1,6}[ \t]+/.exec(before.rest);
    const candidate = heading ? before.rest.slice(heading[0].length) : before.rest;
    const next = textTurnStart(candidate, Boolean(heading), sectionTime);
    if (next) {
      finishTurn();
      current = next;
      current.time = before.time || current.time;
    } else {
      const headerTime = heading ? takeTextTime(candidate) : before;
      if (headerTime.time && !headerTime.rest && (!current || heading)) {
        finishTurn();
        sectionTime = headerTime.time;
      } else if (current) {
        current.body.push(line);
      }
    }
  }
  finishTurn();
  return { turns, brokenCount: 0 };
}

function redactSecrets(text) {
  let count = 0;
  const redactedText = text.replace(SECRETS, () => {
    count++;
    return '[가림]';
  });
  return { text: redactedText, count };
}

async function readSessionFile(file) {
  const { text: fileName, count: nameRedactions } = redactSecrets(file.name);
  const extension = /\.(jsonl|txt|md)$/i.exec(file.name)?.[1].toLowerCase();
  if (!extension) {
    return { fileName, error: '이 파일 형식은 읽을 수 없어요. .jsonl, .txt, .md 파일을 골라 주세요.' };
  }

  try {
    const source = await file.text();
    const fallbackTime = new Date(file.lastModified).toISOString();
    return prepareSessionFile(source, fileName, nameRedactions, extension, fallbackTime);
  } catch {
    return { fileName, error: '파일을 읽지 못했어요. 파일을 다시 골라 주세요.' };
  }
}

function prepareSessionFile(source, fileName, nameRedactions, extension, fallbackTime) {
  const lines = source.replace(/^\uFEFF/, '').split(/\r\n?|\n/);
  const parse = extension === 'jsonl' ? parseJsonlSession : parseTextSession;
  const { turns, brokenCount } = parse(lines);
  if (!turns.length) {
    return {
      fileName,
      brokenCount,
      error: extension === 'jsonl'
        ? '대화 발화를 찾지 못했어요. Claude Code에서 내보낸 대화 파일인지 확인해 주세요.'
        : '대화 발화를 찾지 못했어요. 발화의 첫 줄을 사용자: 또는 AI:로 시작해 주세요.',
    };
  }
  let redactedCount = nameRedactions;
  let datedCount = 0;
  let firstTime;
  let lastTime;
  for (const turn of turns) {
    const { text, count } = redactSecrets(turn.text);
    turn.text = text;
    redactedCount += count;
    if (turn.time) {
      datedCount++;
      if (!firstTime || turn.time < firstTime) firstTime = turn.time;
      if (!lastTime || turn.time > lastTime) lastTime = turn.time;
    } else {
      turn.time = fallbackTime;
    }
  }
  return {
    fileName,
    brokenCount,
    period: { firstTime, lastTime, datedCount, fallbackTime },
    session: { fileName, turns, redactedCount },
  };
}

const dateFormat = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'medium' });
const formatTime = (time) => dateFormat.format(new Date(time));

function renderSessionFile({ fileName, brokenCount, session, period, error }) {
  const item = el('li');
  item.append(el('strong', fileName));
  if (brokenCount) {
    item.append(el('p', '깨진 줄 ' + brokenCount + '개를 건너뛰었어요.', 'hint'));
  }
  if (error) {
    item.append(el('p', error, 'error'));
    return item;
  }

  const { turns, redactedCount } = session;
  const { firstTime, lastTime, datedCount, fallbackTime } = period;
  const userCount = turns.filter(({ role }) => role === 'user').length;
  item.append(el('p', '사용자 발화 ' + userCount + '개 · AI 발화 ' + (turns.length - userCount) + '개 · 가린 항목 ' + redactedCount + '개'));
  if (datedCount) {
    const note = datedCount < turns.length ? ' (시각이 기록된 발화 기준)' : '';
    item.append(el('p', '대화 기간 ' + formatTime(firstTime) + ' ~ ' + formatTime(lastTime) + note));
  } else {
    item.append(el('p', '대화 시각 기록 없음 · 파일 수정 시각 ' + formatTime(fallbackTime)));
  }

  const firstTurn = turns[0];
  const roleLabel = firstTurn.role === 'user' ? '사용자' : 'AI';
  const snippet = firstTurn.text.split('\n', 3).join('\n').slice(0, 280);
  const suffix = snippet.length < firstTurn.text.length ? '…' : '';
  item.append(
    el('p', '첫 발화 미리보기 · ' + roleLabel, 'hint'),
    el('blockquote', snippet + suffix, 'session-preview'),
  );
  return item;
}

async function showSessions() {
  ++submission;
  byId('session-status').textContent = waitingForSessions
    ? '파일 선택이 바뀌었어요. 새 파일로 분석하려면 분석하기를 다시 눌러 주세요.'
    : '';
  waitingForSessions = false;
  const files = Array.from(byId('files').files);
  const fileList = byId('file-list');
  const reading = Promise.all(files.map(readSessionFile));
  pendingSessions = reading;
  fileList.replaceChildren(el('li', files.length ? '대화 파일을 읽고 있어요.' : '선택한 파일이 없어요.'));
  if (!files.length) return;

  const results = await reading;
  if (pendingSessions === reading) fileList.replaceChildren(...results.map(renderSessionFile));
}

byId('input-form').addEventListener('submit', handleSubmit);
byId('files').addEventListener('change', showSessions);
