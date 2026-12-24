// Coleta diária dos projetos em alta.
// 1. Lê a lista do dia em github.com/trending (geral e por linguagem). As páginas da semana e do
//    mês (?since=) são vedadas a robôs no robots.txt, por isso não são lidas.
// 2. Busca os dados de cada projeto na API oficial e guarda a contagem de estrelas do dia.
// 3. Calcula a semana e o mês com esse histórico próprio.
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const LINGUAGENS = ['', 'python', 'javascript', 'typescript', 'java', 'go', 'rust', 'php', 'c%23', 'c++', 'kotlin', 'swift', 'dart', 'ruby', 'html', 'shell'];
const DIAS = 30, MAX = 300;
const SAIDA = 'dados/em-alta.json', HIST = 'dados/historico.json';
const token = process.env.GITHUB_TOKEN;
if (!token) throw new Error('Falta GITHUB_TOKEN');
const espera = ms => new Promise(r => setTimeout(r, ms));
const dia = (menos = 0) => new Date(Date.now() - menos * 864e5).toISOString().slice(0, 10);

function lerPagina(html) {
  const out = [];
  for (const [, a] of html.matchAll(/<article class="Box-row">([\s\S]*?)<\/article>/g)) {
    const nome = a.match(/href="\/([\w.-]+\/[\w.-]+)\/stargazers"/)?.[1];
    const ganho = a.match(/([\d,]+)\s+stars?\s+today/)?.[1];
    if (nome && ganho) out.push([nome, +ganho.replace(/,/g, '')]);
  }
  return out;
}

const hoje = new Map();
for (const l of LINGUAGENS) {
  const r = await fetch('https://github.com/trending' + (l && '/' + l), { headers: { 'User-Agent': 'trending-daily-fetch/1.0' }, signal: AbortSignal.timeout(30000) }).catch(e => ({ ok: false, status: e.message }));
  const lista = r.ok ? lerPagina(await r.text()) : [];
  console.log(`${l || 'geral'}: ${r.status}, ${lista.length} projetos`);
  // A lista geral é indispensável; uma linguagem que falhe só deixa a coleta menor.
  if (!l && lista.length < 5) throw new Error('A lista geral veio vazia. A página do GitHub pode ter mudado.');
  for (const [n, g] of lista) hoje.set(n, Math.max(g, hoje.get(n) || 0));
  await espera(1000);
}

const hist = await readFile(HIST, 'utf8').then(JSON.parse).catch(e => { if (e.code === 'ENOENT') return { inicio: dia(), repos: {} }; throw e; });
const nomes = [...new Set([...hoje.keys(), ...Object.keys(hist.repos)])];

const CAMPOS = 'databaseId nameWithOwner name owner{login avatarUrl} description url homepageUrl stargazerCount forkCount createdAt pushedAt isArchived issues(states:OPEN){totalCount} pullRequests(states:OPEN){totalCount} licenseInfo{spdxId name} primaryLanguage{name} defaultBranchRef{name} repositoryTopics(first:12){nodes{topic{name}}}';
async function api(lote) {
  const query = '{' + lote.map((n, i) => { const [o, r] = n.split('/'); return `r${i}:repository(owner:${JSON.stringify(o)},name:${JSON.stringify(r)}){${CAMPOS}}`; }).join('\n') + '}';
  for (let t = 1; ; t++) {
    const r = await fetch('https://api.github.com/graphql', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'User-Agent': 'trending-daily-fetch/1.0' }, body: JSON.stringify({ query }), signal: AbortSignal.timeout(60000) }).catch(e => ({ ok: false, status: e.message }));
    const j = r.ok ? await r.json() : null;
    // Projetos apagados vêm como null, com um erro ao lado; isso é esperado.
    if (j?.data) return lote.map((_, i) => j.data['r' + i]);
    if (t === 3) throw new Error('API do GitHub: ' + r.status + ' ' + JSON.stringify(j?.errors || '').slice(0, 300));
    await espera(5000 * t);
  }
}

const dados = new Map(), novo = {}, agora = dia(), limite = dia(DIAS);
for (let i = 0; i < nomes.length; i += 40) {
  const lote = nomes.slice(i, i + 40), rs = await api(lote);
  lote.forEach((n, k) => {
    const r = rs[k];
    if (!r) return;
    const h = hist.repos[n] || { e: {} }, ganho = hoje.get(n);
    // Na primeira vez, a contagem de ontem sai do ganho informado na lista do dia.
    if (!Object.keys(h.e).length && ganho !== undefined) h.e[dia(1)] = r.stargazerCount - ganho;
    h.e[agora] = r.stargazerCount;
    if (ganho !== undefined) h.visto = agora;
    for (const d of Object.keys(h.e)) if (d < limite) delete h.e[d];
    if (!h.visto || h.visto < limite) return;
    novo[r.nameWithOwner] = h;
    dados.set(r.nameWithOwner, { ganho, r });
  });
}
if (dados.size < 20) throw new Error('A API devolveu projetos de menos: ' + dados.size);

const passou = Math.round((Date.parse(agora) - Date.parse(hist.inicio)) / 864e5) + 1;
const periodo = n => passou < n ? [] : Object.entries(novo).map(([nome, h]) => {
  const base = Object.keys(h.e).filter(d => d >= dia(n)).sort()[0];
  return [nome, h.e[agora] - h.e[base]];
}).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, MAX);
const listas = {
  hoje: [...dados].filter(([, d]) => d.ganho !== undefined).map(([n, d]) => [n, d.ganho]).sort((a, b) => b[1] - a[1]).slice(0, MAX),
  semana: periodo(7), mes: periodo(30),
};

const repos = {};
for (const [n] of Object.values(listas).flat()) {
  const { r } = dados.get(n);
  // Mesmos nomes de campo da API de busca, para a página tratar tudo igual.
  repos[n] ??= {
    id: r.databaseId, name: r.name, full_name: r.nameWithOwner, owner: { login: r.owner.login, avatar_url: r.owner.avatarUrl },
    description: r.description || '', html_url: r.url, homepage: r.homepageUrl || '', stargazers_count: r.stargazerCount, forks_count: r.forkCount,
    open_issues_count: r.issues.totalCount + r.pullRequests.totalCount, created_at: r.createdAt, pushed_at: r.pushedAt, archived: r.isArchived,
    license: r.licenseInfo && { spdx_id: r.licenseInfo.spdxId || 'NOASSERTION', name: r.licenseInfo.name }, language: r.primaryLanguage?.name || null,
    default_branch: r.defaultBranchRef?.name || 'main', topics: r.repositoryTopics.nodes.map(t => t.topic.name),
  };
}
await mkdir('dados', { recursive: true });
await writeFile(SAIDA, JSON.stringify({ coletado: new Date().toISOString(), inicio: hist.inicio, ...listas, repos }) + '\n');
await writeFile(HIST, JSON.stringify({ inicio: hist.inicio, repos: novo }) + '\n');
console.log(`Hoje ${listas.hoje.length}, semana ${listas.semana.length}, mês ${listas.mes.length}, acompanhados ${Object.keys(novo).length}, dia ${passou} do histórico`);
