import type { Phrase } from './lessons.ts'

export type ConversationFocus = 'listening' | 'speaking' | 'clarification'

type Clue = { id: string; prompt: string; hint: string }
export type ConversationClue =
  | (Clue & { kind: 'listening' | 'kana'; japanese: string; choices: readonly [string, string, string] })
  | (Clue & { kind: 'speaking'; japanese?: string; meaning?: string; model: Phrase })

const listen = (id: string, prompt: string, japanese: string, choices: readonly [string, string, string], hint: string): ConversationClue =>
  ({ id, kind: 'listening', prompt, japanese, choices, hint })
const speak = (id: string, prompt: string, model: Phrase, hint: string, japanese?: string, meaning?: string): ConversationClue =>
  ({ id, kind: 'speaking', prompt, japanese, meaning, model, hint })

const repeat: Phrase = ['もう一度{いちど}お願{ねが}いします。', 'Mō ichido onegaishimasu.', 'Please say that again.', '麻煩你再講一次。']
const slower: Phrase = ['もう少{すこ}しゆっくりお願{ねが}いします。', 'Mō sukoshi yukkuri onegaishimasu.', 'A little more slowly, please.', '麻煩你講慢少少。']
const coachQuestion: Phrase = ['今日{きょう}の練習{れんしゅう}はどうでしたか？', 'Kyō no renshū wa dō deshita ka?', 'How was today’s practice?', '今日練習點樣呀？']
const improve: Phrase = ['何{なに}を直{なお}した方{ほう}がいいですか？', 'Nani o naoshita hō ga ii desu ka?', 'What should I work on?', '我應該改善啲咩？']
const confirmFootwork: Phrase = ['足{あし}をもっと動{うご}かす、ということですか？', 'Ashi o motto ugokasu, to iu koto desu ka?', 'Do you mean I should move my feet more?', '你係咪即係話要郁多啲對腳？']

export const coachPhrases = [coachQuestion, improve, repeat, slower, confirmFootwork]

export const coachPartnerSheet = `卓球のあとに（５〜１０分）

１．まず、学習者から質問するまで待ってください。
２．直すとよいことを一つだけ、短く答えてください。
　　例：「もう少し足を動かした方がいいですね。」
３．聞き返されたら、少しゆっくり、同じ言葉で答えてください。
４．もう一度やってみましょう。今度は別のアドバイスを一つ伝えてください。

終わったら確認してください。
□ 自分から質問できた　□ 大事な点が伝わった
□ 聞き返したり、聞いたことを確認したりできた
よかったことと、次に練習するとよいことを一つずつ伝えてください。`

export const baselineClues: ConversationClue[] = [
  listen('start-keyword', 'Which topic did you hear?', '練習{れんしゅう}です。', ['Practice', 'A meal', 'A meeting'], '練習 is like Cantonese 練習. Listen for the Japanese sound, れんしゅう.'),
  listen('start-gist', 'Your friend is explaining a plan. What is the main message?', '今日{きょう}は行{い}けません。明日{あした}なら行{い}けます。', ['They can go tomorrow, but not today.', 'They can go today, but not tomorrow.', 'They can go both days.'], 'Listen for the difference between いけません and いけます.'),
  listen('start-contrast', 'The speaker corrects the day. Which day is it?', '金曜日{きんようび}じゃなくて、土曜日{どようび}です。', ['Saturday', 'Friday', 'Both Friday and Saturday'], 'じゃなくて cancels the first option, like 唔係…係….'),
  speak('start-reply', 'Listen to a friend’s question. Give one short answer about yourself or make up an example.',
    ['卓球{たっきゅう}が好{す}きです。', 'Takkyū ga suki desu.', 'I like table tennis.', '我鍾意打乒乓波。'],
    'The question is about what you like doing. One activity is enough.', '趣味{しゅみ}は何{なん}ですか。', 'What are your hobbies?'),
  speak('start-initiate', 'Practice just ended. Start a conversation by asking the coach how it went.', coachQuestion, 'Start with 今日, meaning today.'),
  speak('start-repair', 'You didn’t catch the question. Ask the speaker to say it again.', repeat, 'Try the chunk もう一度, meaning one more time.',
    'どちらの出身{しゅっしん}ですか。', 'Where are you from?'),
]

export const kanaClues: ConversationClue[] = [
  { id: 'start-hiragana', kind: 'kana', prompt: 'Which pronunciation matches this hiragana word?', japanese: 'ともだち',
    choices: ['tomodachi', 'toshokan', 'tamago'], hint: 'It starts with と, to.' },
  { id: 'start-katakana', kind: 'kana', prompt: 'Which pronunciation matches this katakana word?', japanese: 'コーチ',
    choices: ['kōchi', 'kēki', 'kōhī'], hint: 'The long-vowel mark ー holds the previous sound.' },
]

export const coachClues: ConversationClue[] = [
  listen('coach-feedback', 'What does the coach want you to work on?', '昨日{きのう}の試合{しあい}はよかったけど、もう少{すこ}し足{あし}を動{うご}かした方{ほう}がいいですね。',
    ['Move your feet more.', 'Change how you hold the racket.', 'Skip the next match.'], 'けど means “but.” The improvement comes after it. 足 means feet.'),
  speak('coach-ask', 'Ask the coach for one thing to work on next time.', improve, 'You can keep it short. 直す means to correct or fix.'),
  speak('coach-followup', 'Listen to the coach’s reply. Check that you understood it or ask them to repeat it.', confirmFootwork,
    'Try repeating the key detail and adding ということですか？', 'もっと足{あし}を動{うご}かした方{ほう}がいいですね。', 'You should move your feet more.'),
]

export const followUpClues: Record<ConversationFocus, ConversationClue> = {
  listening: listen('review-change', 'Listen for the change. Which day should you confirm?',
    '土曜日{どようび}の練習{れんしゅう}はありません。日曜日{にちようび}です。', ['Sunday', 'Saturday', 'Both days'], 'ありません rules out the first day.'),
  speaking: speak('review-ask', 'Next practice has just ended. Start an exchange and ask one thing you can improve.',
    improve, 'A short polite question is enough.'),
  clarification: speak('review-confirm', 'The coach changes the practice plan. Check the new day back in Japanese.',
    ['日曜日{にちようび}ということですか？', 'Nichiyōbi to iu koto desu ka?', 'Do you mean Sunday?', '你係咪即係話星期日？'],
    'Repeat the day you heard, then add ということですか？', '土曜日{どようび}じゃなくて、日曜日{にちようび}です。', 'It’s Sunday, not Saturday.'),
}

export const conversationClues = new Map([...baselineClues, ...kanaClues, ...coachClues, ...Object.values(followUpClues)].map(clue => [clue.id, clue]))
export const conversationAudio = new Set([
  ...coachPhrases.map(phrase => phrase[0]),
  ...[...conversationClues.values()].flatMap(clue => clue.kind === 'speaking'
    ? [clue.japanese, clue.model[0]].filter((text): text is string => !!text)
    : clue.kind === 'listening' ? [clue.japanese] : []),
])

export const coachTutorPrompt = `Be my Japanese table tennis conversation partner for 5–10 minutes. I speak Cantonese and read Traditional Chinese. My level is still being established. Ask one question or give one coach reply at a time, and wait for my spoken response. Start with a natural, short Japanese line and no transcript. If I get stuck, repeat more slowly and then give a brief English or Cantonese hint. Let me try before offering a model; add furigana if you show Japanese text. Let me start by asking how practice went. Give one useful suggestion, then vary the answer or ask a follow-up. Let me ask for repetition or confirm what I heard. Accept short understandable Japanese; correct meaning-changing errors first. At the end, tell me what I managed independently, where I needed help, and one thing to rehearse next. Do not claim to assess pronunciation from text.`
