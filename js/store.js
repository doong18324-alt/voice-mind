const read = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));

// 기본 전송처: 광주보건대 온케어 구글 시트(VitalOnCare_DB). 대상자 탭과 평가결과 탭(moduleId: onvoice)에 기록된다.
const DEFAULT_URL = 'https://script.google.com/macros/s/AKfycbwrucnseeS3eWrXXztyXH4xT010MJ74qPPoaBZlCS_VKaiJHAieMOZl2p7cL12f4RHw/exec';

export const settings = {
  get: () => ({ assessor: '', site: '', sync: true, url: '', ...read('vm.settings', {}) }),
  set: v => write('vm.settings', { ...settings.get(), ...v })
};
export const sessions = {
  all: () => read('vm.sessions', []),
  get: id => sessions.all().find(s => s.id === id),
  save: s => { const a = sessions.all().filter(x => x.id !== s.id); a.push(s); write('vm.sessions', a); },
  remove: id => write('vm.sessions', sessions.all().filter(x => x.id !== id)),
  byCode: code => sessions.all().filter(s => s.subject.code === code).sort((a, b) => a.time - b.time)
};

const outbox = { get: () => read('vm.outbox', []), set: v => write('vm.outbox', v) };
export const pending = () => outbox.get().length;

function rows(s) {
  const st = settings.get();
  const subject = { id: 'vm-' + s.subject.code, code: s.subject.code, name: s.subject.name || '', birthYear: s.subject.birthYear || '', sex: s.subject.sex || '', site: st.site, consent: true, research: !!s.subject.research, memo: '온보이스', createdAt: s.time, updatedAt: s.time };
  const result = {
    id: s.id, time: s.time, subjectId: subject.id, subjectCode: s.subject.code, moduleId: 'onvoice', moduleTitle: '온보이스 음성·PHQ-9 선별',
    level: s.level, summary: s.summary, assessor: st.assessor, role: '', studentId: '', dept: '', site: st.site, approved: false,
    metrics: { voice: s.voice, contrast: s.contrast, tasks: s.tasks, model: s.model || null, phqTotal: s.phq?.total ?? null, researchConsent: !!s.subject.research, gds15: s.gds?.total ?? null },
    flags: s.flags, answers: { ...(s.phq?.answers || {}), ...(s.gds?.answers || {}) }, memo: '', photoIds: []
  };
  const v = s.voice || {}, sc = s.scores || [], r3 = x => x == null ? '' : Math.round(x * 1000) / 1000;
  const voice = {
    id: s.id, time: s.time, code: s.subject.code, name: s.subject.name || '', birthYear: s.subject.birthYear || '', sex: s.subject.sex || '', site: st.site, assessor: st.assessor,
    level: s.level, phq9: s.phq?.total ?? '', item9: s.phq?.item9 ?? '', profile: s.profile ?? '',
    sc_speed: sc[0] ?? '', sc_flow: sc[1] ?? '', sc_melody: sc[2] ?? '', sc_energy: sc[3] ?? '', sc_clarity: sc[4] ?? '', sc_mood: sc[5] ?? '',
    articRate: r3(v.articRate), speechRate: r3(v.speechRate), pauseMean: r3(v.pauseMean), pausePerMin: r3(v.pausePerMin), pauseRatio: r3(v.pauseRatio), f0Mean: r3(v.f0Mean), f0SdSt: r3(v.f0SdSt), intSd: r3(v.intSd), hnr: r3(v.hnr), jitterApprox: r3(v.jitterApprox), shimmerApprox: r3(v.shimmerApprox), speechSec: r3(v.speechSec), summary: (s.subject.research ? '[연구동의] ' : '') + s.summary
  };
  return [{ kind: 'subject', op: 'upsert', data: subject }, { kind: 'result', op: 'upsert', data: result }, { kind: 'voice', op: 'upsert', data: voice }];
}

export function enqueue(s) { if (!settings.get().sync) return; outbox.set(outbox.get().filter(x => x.id !== s.id).concat([{ id: s.id }])); }

export async function flush() {
  const st = settings.get(), url = st.url || DEFAULT_URL;
  if (!st.sync) return { sent: 0 };
  let box = outbox.get(), sent = 0;
  for (const it of box) {
    const s = sessions.get(it.id);
    if (!s) { box = box.filter(x => x.id !== it.id); continue; }
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ app: 'vital-oncare', source: 'onvoice', items: rows(s) }) });
    const j = await r.json().catch(() => ({ ok: r.ok }));
    if (!j.ok) throw new Error(j.error || '전송 실패');
    box = box.filter(x => x.id !== it.id); sent++;
    outbox.set(box);
  }
  write('vm.lastSync', Date.now());
  return { sent };
}
export const lastSync = () => read('vm.lastSync', null);
