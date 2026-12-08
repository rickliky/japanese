export const blocks = [
  ['kana', 'Kana & reading', 15],
  ['vocabulary', 'Vocabulary & retrieval', 10],
  ['grammar', 'Grammar', 10],
  ['listening', 'Listening & shadowing', 10],
  ['speaking', 'Speaking', 10],
  ['interview', 'Interview & daily check', 5],
] as const

export type Activity = typeof blocks[number][0]
export const dailyMinutes = blocks.reduce((total, [, , minutes]) => total + minutes, 0)
export const kanaPassRatio = 0.8
export const supportedPassScore = 2

export const roadmap = [
  ['Sounds, first hiragana, polite noun sentences', 'Name, origin, residence and work', 'Recognize taught kana and answer learned questions with support.'],
  ['Remaining basic hiragana, first katakana, verbs, numbers and time', 'Routines, work and family', 'Give a short introduction and hold a supported exchange.'],
  ['Katakana, tense and negatives', 'Life in Japan, hobbies and weekends', 'Read short phrases with furigana and answer familiar question variants.'],
  ['Finish introducing basic katakana; consolidate particles', 'Career and learning motivation', 'Try a short prepared mock interview and test kana recognition.'],
  ['Kana review and high-value kanji readings in context', 'Sports and workplace small talk', 'Reuse familiar grammar in a new situation.'],
  ['More verbs, past events, plans and reasons', 'Work and career ambitions', 'Describe routine responsibilities in short sentences.'],
  ['Requests, time, clarification and connectors', 'Workplace requests and schedules', 'Handle a role-play and ask for repetition.'],
  ['Consolidation and practical reading/listening', 'Teams, leadership and simple career history', 'Hold a supported career conversation.'],
  ['Sequence, cause and effect', 'Problems and responses', 'Describe a familiar problem in short sentences.'],
  ['Opinions, reasons and polite responses', 'Strengths, motivations and decisions', 'Answer a familiar question phrased differently.'],
  ['Targeted review, comprehension and repair phrases', 'Hiring-manager and HR mock interviews', 'Handle short follow-ups without a script.'],
  ['Review and retention', 'Mock interview and spontaneous conversation', 'Run the end assessment and make a next-90-day plan.'],
] as const

export const checkpoints = [
  { week: 2, hiragana: 46, katakana: 20, vocabulary: 60, grammar: 8, native: 8, interview: 3, conversationMinutes: 2, introSeconds: 20 },
  { week: 4, hiragana: 46, katakana: 46, vocabulary: 120, grammar: 16, native: 16, interview: 8, conversationMinutes: 5, introSeconds: 60 },
  { week: 8, hiragana: 46, katakana: 46, vocabulary: 240, grammar: 32, native: 32, interview: 15, conversationMinutes: 8, introSeconds: 90 },
  { week: 12, hiragana: 46, katakana: 46, vocabulary: 360, grammar: 48, native: 48, interview: 25, conversationMinutes: 10, introSeconds: 90 },
] as const

export const skillLabels = {
  kana: 'Kana recognition',
  vocabulary: 'Vocabulary recall',
  grammar: 'Grammar application',
  reading: 'Reading comprehension',
  listening: 'Listening comprehension',
  speaking: 'Speaking',
  pronunciation: 'Pronunciation',
  interview: 'Interview response',
} as const

export const rubric = [
  'Unable after an attempt',
  'Substantial assistance',
  'Partial response or some assistance',
  'Independent in a familiar context',
  'Independent transfer to a new variant',
] as const

export const sourceLabels = {
  'browser-quiz': 'Browser check',
  'self-report': 'Learner self-report',
  'native-feedback': 'Native-speaker feedback',
  'assessable-audio': 'Reviewed audio',
  'ai-text': 'AI text feedback',
} as const
