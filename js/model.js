// AI허브 안심존에서 학습·반출한 모델을 넣는 자리.
// 형식 예: { name, version, features: ['articRate', ...], mean: [...], sd: [...], coef: [...], intercept, threshold }
// (표준화 후 로지스틱 회귀). 모델이 없으면 음성 지표는 참고용으로만 표시한다.
export const MODEL = null;

export function predict(f) {
  if (!MODEL || !f) return null;
  let z = MODEL.intercept;
  for (let i = 0; i < MODEL.features.length; i++) {
    const v = f[MODEL.features[i]];
    if (v == null) return null;
    z += MODEL.coef[i] * (v - MODEL.mean[i]) / MODEL.sd[i];
  }
  const p = 1 / (1 + Math.exp(-z));
  return { p, positive: p >= MODEL.threshold, name: MODEL.name, version: MODEL.version };
}
