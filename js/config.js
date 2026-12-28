// config.js — 로그인과 서버 저장(Firebase) 설정
'use strict';

// Firebase 콘솔의 "프로젝트 설정 → 내 앱"에 나오는 값 두 개를 넣는다.
// 둘 다 비어 있으면 로그인 없이 이 기기에만 저장한다(예전 방식).
// 이 값들은 비밀번호가 아니라 프로젝트를 가리키는 공개 식별자다. 저장 내용은 Firestore 규칙이 지킨다.
const FIREBASE = {
  apiKey: 'AIzaSyD3CGn_B90hHWbFF0ysWgnmM5nxn8HQrCc',
  projectId: 'joonbro0514',
};
