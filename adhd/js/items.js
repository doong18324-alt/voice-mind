// 성인용 ADHD 자기보고 척도 ASRS-v1.1 선별지(파트 A) 6문항.
// 아래 text는 문항 주제만 적은 임시 표기다. 사용 전에 공식 한국어판 문구를 그대로 붙여 넣고 OFFICIAL을 true로 바꾼다.
export const OFFICIAL = false;
export const ITEMS = [
  { text: '문항 1: 일의 마지막 세부 사항을 마무리하는 데 어려움', sometimes: true },
  { text: '문항 2: 순서를 정해 체계적으로 해야 하는 일에서의 어려움', sometimes: true },
  { text: '문항 3: 약속이나 해야 할 일을 기억하는 데 어려움', sometimes: true },
  { text: '문항 4: 생각을 많이 해야 하는 일을 피하거나 미룸', sometimes: false },
  { text: '문항 5: 오래 앉아 있을 때 손발을 가만두지 못함', sometimes: false },
  { text: '문항 6: 모터가 달린 것처럼 지나치게 활동적임', sometimes: false }
];
export const OPTIONS = ['전혀 그렇지 않다', '거의 그렇지 않다', '약간 혹은 가끔 그렇다', '자주 그렇다', '매우 자주 그렇다'];

// 0~6점 방식: 문항 1~3은 '가끔' 이상, 문항 4~6은 '자주' 이상이면 1점. 4점 이상 선별 양성.
// 0~24점 방식: 응답 0~4점 합산. 14점 이상 선별 양성. 구간 0~9, 10~13, 14~17, 18~24.
export function score(ans) {
  const s6 = ITEMS.reduce((t, it, k) => t + (ans[k] >= (it.sometimes ? 2 : 3) ? 1 : 0), 0);
  const s24 = ans.reduce((t, v) => t + v, 0);
  const band = s24 <= 9 ? '낮은 음성 구간' : s24 <= 13 ? '높은 음성 구간' : s24 <= 17 ? '낮은 양성 구간' : '높은 양성 구간';
  return { s6, s24, pos6: s6 >= 4, pos24: s24 >= 14, band };
}

// 시험 응답 세 세트(확인 화면에서 사용)
export const TESTS = [
  { name: '세트 1: 전 문항 전혀 그렇지 않다', ans: [0, 0, 0, 0, 0, 0], s6: 0, s24: 0, pos6: false, pos24: false },
  { name: '세트 2: 전 문항 매우 자주 그렇다', ans: [4, 4, 4, 4, 4, 4], s6: 6, s24: 24, pos6: true, pos24: true },
  { name: '세트 3: 문항 1~3 가끔, 문항 4 자주, 문항 5~6 가끔', ans: [2, 2, 2, 3, 2, 2], s6: 4, s24: 13, pos6: true, pos24: false }
];

export const READING = '아침에 일어나면 먼저 창문을 열고 바깥 공기를 들입니다. 물을 한 잔 마신 뒤 오늘 해야 할 일을 차례대로 떠올려 봅니다. 급한 일과 천천히 해도 되는 일을 나누고, 가장 먼저 할 일 하나를 정합니다. 일을 시작하면 중간에 다른 생각이 떠오르기도 하지만, 잠시 적어 두고 하던 일로 돌아옵니다. 한 가지를 끝내면 자리에서 일어나 가볍게 몸을 풀고 다음 일을 시작합니다.';

export const FEATURES = [
  ['f0SdSt', '음높이 변동', '반음', 1],
  ['intSd', '음량 변동', 'dB', 1],
  ['speechRate', '말속도', '음절/초', 1],
  ['pauseRatio', '쉼 비율', '%', 0]
];
