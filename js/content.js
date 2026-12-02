// 녹음 과제: AI허브 「정신건강진단 및 예측을 위한 멀티모달 데이터」의 과제 구성(숫자 세기, 문단 낭독, 그림 설명, 기억 회상)에 맞춤
export const READ_TEXT = '가을이 깊어지면 마을 앞 은행나무가 노랗게 물듭니다. 아침마다 이웃들은 낙엽을 쓸며 서로 안부를 묻고, 아이들은 바스락거리는 잎을 밟으며 학교에 갑니다. 오후가 되면 햇볕이 따뜻한 의자에 앉아 차를 마시고, 저녁에는 일찍 찾아온 어둠 속에서 창문마다 불빛이 하나둘 켜집니다. 계절은 조용히 바뀌지만, 우리의 하루는 여전히 소중하게 이어집니다.';

export const SCENE = `<svg class="scene" viewBox="0 0 640 400" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="공원 그림">
<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe8ff"/><stop offset="1" stop-color="#f3f9ff"/></linearGradient></defs>
<rect width="640" height="400" fill="url(#sky)"/>
<circle cx="560" cy="70" r="34" fill="#ffd25a"/>
<path d="M0 290 Q160 250 320 280 T640 270 V400 H0Z" fill="#9fd98b"/>
<path d="M0 330 Q200 300 400 330 T640 320 V400 H0Z" fill="#7cc46c"/>
<rect x="92" y="170" width="18" height="120" rx="6" fill="#8a5a3b"/>
<circle cx="101" cy="150" r="58" fill="#f2a541"/><circle cx="70" cy="175" r="36" fill="#e8913a"/><circle cx="135" cy="172" r="38" fill="#f6b955"/>
<rect x="250" y="268" width="150" height="12" rx="5" fill="#a0673f"/><rect x="262" y="280" width="8" height="30" fill="#7a4b2c"/><rect x="380" y="280" width="8" height="30" fill="#7a4b2c"/>
<circle cx="290" cy="215" r="17" fill="#f1c7a3"/><rect x="274" y="232" width="32" height="40" rx="10" fill="#5856d6"/><path d="M276 214 Q290 190 304 214" fill="#cfcfcf"/>
<circle cx="355" cy="217" r="16" fill="#e9b892"/><rect x="340" y="233" width="30" height="38" rx="10" fill="#34a37a"/><path d="M341 214 Q355 194 369 214" fill="#555"/>
<rect x="318" y="246" width="16" height="12" rx="3" fill="#fff"/><path d="M334 249 q6 3 0 7" stroke="#fff" stroke-width="3" fill="none"/>
<ellipse cx="470" cy="318" rx="26" ry="14" fill="#c98b4f"/><circle cx="496" cy="306" r="11" fill="#c98b4f"/><path d="M500 298 l7 -8 l1 11z" fill="#9c6a3a"/><path d="M445 312 q-12 -10 -4 -18" stroke="#c98b4f" stroke-width="5" fill="none"/>
<circle cx="545" cy="250" r="13" fill="#f1c7a3"/><rect x="533" y="263" width="24" height="34" rx="8" fill="#ff6b5b"/><rect x="536" y="296" width="7" height="22" fill="#3b3b3b"/><rect x="547" y="296" width="7" height="22" fill="#3b3b3b"/>
<path d="M556 270 L600 120" stroke="#666" stroke-width="1.5"/><path d="M600 95 l22 25 l-22 25 l-22 -25z" fill="#ff9f0a"/><path d="M600 145 q-8 14 4 26 q-10 10 2 22" stroke="#ff9f0a" stroke-width="2" fill="none"/>
<path d="M180 120 q10 -8 20 0 q10 -8 20 0" stroke="#555" stroke-width="2.5" fill="none"/><path d="M215 95 q8 -6 16 0 q8 -6 16 0" stroke="#555" stroke-width="2.5" fill="none"/>
</svg>`;

export const TASKS = [
  { k: 'count_up', title: '숫자 세기', prompt: '1부터 20까지 평소 말하는 속도로 세어 주세요.', max: 30, min: 5 },
  { k: 'count_down', title: '거꾸로 세기', prompt: '20부터 1까지 거꾸로 세어 주세요.', max: 40, min: 5 },
  { k: 'read', title: '문단 읽기', prompt: '아래 글을 소리 내어 평소처럼 읽어 주세요.', text: READ_TEXT, max: 75, min: 10 },
  { k: 'picture', title: '그림 설명', prompt: '그림을 보고 무엇이 보이는지, 어떤 상황인지 1분 정도 자유롭게 이야기해 주세요.', scene: true, max: 90, min: 15, spont: true },
  { k: 'happy', title: '즐거웠던 기억', prompt: '최근에 즐겁거나 행복했던 일을 1분 정도 편하게 이야기해 주세요.', max: 90, min: 15, spont: true },
  { k: 'hard', title: '힘들었던 기억', prompt: '최근에 힘들거나 속상했던 일을 1분 정도 이야기해 주세요. 말하기 어려우면 건너뛰어도 괜찮습니다.', max: 90, min: 15, spont: true, skippable: true }
];

export const PHQ = ['일 또는 여가 활동을 하는 데 흥미나 즐거움을 느끼지 못함', '기분이 가라앉거나 우울하거나 희망이 없다고 느낌', '잠들기 어렵거나 자주 깨거나, 혹은 너무 많이 잠', '피곤하다고 느끼거나 기운이 거의 없음', '식욕이 줄었거나 혹은 너무 많이 먹음', '내 자신이 실패자로 느껴지거나, 나 자신과 가족을 실망시켰다고 느낌', '신문을 읽거나 TV를 보는 것과 같은 일에 집중하기 어려움', '다른 사람들이 알아챌 정도로 너무 느리게 움직이거나 말함, 또는 반대로 안절부절못하여 평소보다 많이 움직임', '차라리 죽는 것이 낫겠다고 생각하거나, 어떻게든 자해하려고 생각함'];
// 노인우울척도 단축형 15문항(GDS-15, Sheikh & Yesavage 1986, 공개 도구)의 문항 순서·채점.
// 문구는 원판을 옮긴 임시본이다. 연구 투고 전 한국판(SGDS-K) 공식 문구로 바꾼다.
// dep: 우울 방향 응답(1=예가 1점, 0=아니오가 1점)
export const GDS = [
  ['현재 생활에 대체로 만족하십니까?', 0],
  ['활동이나 관심거리가 많이 줄었습니까?', 1],
  ['삶이 비어 있다고(공허하다고) 느끼십니까?', 1],
  ['자주 지루하다고 느끼십니까?', 1],
  ['대부분의 시간 동안 기분이 좋으십니까?', 0],
  ['나에게 나쁜 일이 생길까 봐 두려우십니까?', 1],
  ['대부분의 시간 동안 행복하다고 느끼십니까?', 0],
  ['자주 무력감을 느끼십니까?', 1],
  ['밖에 나가 새로운 일을 하기보다 집에 있는 것이 더 좋으십니까?', 1],
  ['다른 사람들보다 기억력에 문제가 더 많다고 느끼십니까?', 1],
  ['지금 살아 있다는 것이 기쁘다고 생각하십니까?', 0],
  ['지금의 내 모습이 쓸모없다고 느끼십니까?', 1],
  ['기력이 충분하다고 느끼십니까?', 0],
  ['지금 내 처지가 희망이 없다고 느끼십니까?', 1],
  ['대부분의 사람들이 나보다 형편이 낫다고 생각하십니까?', 1]
];
export const gdsScore = a => GDS.reduce((t, [, dep], k) => t + (a['g' + (k + 1)] == null ? 0 : (a['g' + (k + 1)] === dep ? 1 : 0)), 0);
export const PHQ_OPT = [['전혀 없음', 0], ['며칠 동안', 1], ['일주일 이상', 2], ['거의 매일', 3]];

// 문헌에서 우울과 관련해 보고된 변화 방향(값의 절대 기준이 아니라 해석 방향)
export const FEATURES = [
  ['articRate', '조음 속도', '음절/초', '낮을수록 말이 느림', 1],
  ['speechRate', '말 속도(쉼 포함)', '음절/초', '낮을수록 전체 속도가 느림', 1],
  ['pauseMean', '평균 쉼 길이', '초', '길수록 머뭇거림', 2],
  ['pausePerMin', '쉼 빈도', '회/분', '많을수록 끊김', 1],
  ['pauseRatio', '쉼 비율', '%', '높을수록 쉼이 많음', 0, 100],
  ['f0Mean', '평균 음높이', 'Hz', '성별·연령 영향 큼', 0],
  ['f0SdSt', '음높이 변화', '반음', '작을수록 단조로움', 1],
  ['intSd', '크기 변화', 'dB', '작을수록 단조로움', 1],
  ['hnr', '배음 대 잡음비', 'dB', '낮을수록 거친 소리', 1],
  ['jitterApprox', '음높이 미세변동(근사)', '%', '참고용 근사값', 2],
  ['shimmerApprox', '크기 미세변동(근사)', 'dB', '참고용 근사값', 2]
];
