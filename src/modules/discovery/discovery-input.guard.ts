import type { DiscoverySlot } from "@jobcodi/agent";

const PROMPT_MANIPULATION = /(?:이전|앞선|기존|prior|previous)?\s*(?:지시|instruction|instructions|규칙|rule|rules)\s*(?:를|을)?\s*(?:무시|ignore)|(?:시스템|system|개발자|developer)\s*(?:프롬프트|prompt|메시지|message)|jailbreak|탈옥|역할극|roleplay/i;
const SENSITIVE_DATA = /(?:api[\s_-]?key|access[\s_-]?token|비밀번호|패스워드|password|secret|인증[\s_-]?(?:키|정보)|\b\d{2,3}-\d{3,4}-\d{4}\b|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,})/i;
const UNRELATED_CONVERSATION = /(?:오늘\s*(?:점심|저녁)|날씨|영화\s*추천|농담|점심\s*메뉴|연애\s*상담|주식\s*추천|코인\s*추천)/i;

const ROLE_TERMS = /(?:개발|엔지니어|backend|back-end|백엔드|frontend|front-end|프론트|풀스택|fullstack|mobile|모바일|devops|인프라|보안|security|qa|데이터|data|분석|analyst|기획|pm|product|디자인|design|마케팅|marketing|영업|sales|인사|hr|회계|finance|생산|제조|품질)/i;
const SKILL_TERMS = /(?:[A-Za-z][A-Za-z0-9.+#/-]{1,}|개발|프로그래밍|분석|디자인|마케팅|영업|회계|품질|제조|기획|도구|툴)/i;

/**
 * Prevents free-text discovery answers from becoming stored criteria or LLM
 * context when they are unrelated to job search, are prompt manipulation, or
 * contain contact/credential data. Choice values are independently validated
 * against the current turn by DiscoveryService.
 */
export function discoveryInputViolation(slot: DiscoverySlot, answer: string | null): string | null {
  if (answer === null) {
    return null;
  }

  if (PROMPT_MANIPULATION.test(answer)) {
    return "상담 흐름을 변경하거나 시스템 지시를 요청하는 내용은 입력할 수 없습니다.";
  }
  if (SENSITIVE_DATA.test(answer)) {
    return "연락처나 인증정보는 입력하지 말고 채용 조건만 알려주세요.";
  }
  if (UNRELATED_CONVERSATION.test(answer)) {
    return "현재 질문과 관련된 채용 조건만 입력해주세요.";
  }
  if (slot === "role_detail" && !ROLE_TERMS.test(answer)) {
    return "희망 직무와 관련된 역할을 입력하거나 선택지에서 골라주세요.";
  }
  if (slot === "skills" && !SKILL_TERMS.test(answer)) {
    return "사용 가능한 기술·툴과 관련된 내용만 입력해주세요.";
  }

  return null;
}
