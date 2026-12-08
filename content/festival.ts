export const festivalSkills = ['kana', 'reading', 'listening', 'speaking'] as const
export type FestivalSkill = typeof festivalSkills[number]
export type ChoiceClue = {
  id: string
  skill: Exclude<FestivalSkill, 'speaking'>
  japanese: string
  task: string
  choices: readonly [answer: string, ...alternatives: string[]]
  hint: string
}
export type SpeakingClue = {
  id: string
  skill: 'speaking'
  japanese: string
  task: string
  model: string
  hint: string
}
export type FestivalClue = ChoiceClue | SpeakingClue

function choice(id: string, skill: ChoiceClue['skill'], japanese: string, task: string, choices: ChoiceClue['choices'], hint: string): ChoiceClue {
  return { id, skill, japanese, task, choices, hint }
}

function say(id: string, japanese: string, task: string, model: string, hint: string): SpeakingClue {
  return { id, skill: 'speaking', japanese, task, model, hint }
}

const dayOne = [
  choice('gate-a', 'kana', 'あ', 'Find the sound for this sign.', ['a', 'o', 'e'], 'It’s the first of the five vowel sounds.'),
  choice('gate-ko', 'kana', 'こ', 'Find the sound for the second sign.', ['ko', 'ki', 'ke'], 'This sign belongs to the か row.'),
  choice('gate-friend', 'reading', 'ともだち', 'Who is this ticket for?', ['A friend', 'A teacher', 'A student'], 'Think of 朋友.'),
  choice('gate-family', 'reading', '私の家族です。', 'What does the visitor’s card say?', ['This is my family.', 'This is my friend.', 'I’m a student.'], 'の can work like 嘅. 家族 is family.'),
  choice('gate-japanese', 'listening', '日本語', 'Which sign does the guide say?', ['Japanese language', 'Hong Kong', 'Company'], 'Listen for a language.'),
  choice('gate-origin', 'listening', 'どちらの出身ですか。', 'What does the host ask?', ['Where are you from?', 'What is your name?', 'Where do you work?'], '出身 means where someone is from.'),
  say('gate-intro', '自己紹介をお願いします。', 'Introduce yourself or a pretend character. A name is enough to try; add where you’re from if you can.', 'はじめまして。アレックスです。香港出身です。よろしくお願いします。', 'Start with your name, then です.'),
]

const dayTwo = {
  kana: {
    base: [
      choice('stall-i', 'kana', 'い', 'Decode a sound on the stall sign.', ['i', 'e', 'a'], 'This is another vowel sign.'),
      choice('stall-sa', 'kana', 'さ', 'Decode the second sound.', ['sa', 'shi', 'se'], 'This is the first sound in the さ row.'),
    ],
    stretch: [
      choice('stall-kata-ko', 'kana', 'コ', 'Decode this katakana sign.', ['ko', 'ke', 'ku'], 'Katakana can write the same sounds as hiragana.'),
      choice('stall-kata-me', 'kana', 'メ', 'Decode the second katakana sign.', ['me', 'nu', 'ma'], 'It starts with an m sound.'),
    ],
  },
  reading: {
    base: [
      choice('stall-money', 'reading', 'おかね', 'Which item do you bring to pay?', ['Money', 'A bag', 'A book'], 'Think of 錢.'),
      choice('stall-student', 'reading', '姉も学生です。', 'What does the stallholder say?', ['My older sister is a student too.', 'My younger sister is at work.', 'My older brother is a student.'], 'も works like 都. 学生 is student.'),
    ],
    stretch: [
      choice('stall-time', 'reading', '祭りは土曜日の午後二時からです。雨でも開きます。', 'Which plan matches the notice?', ['Go at 2 p.m. on Saturday even if it rains.', 'Go at 2 p.m. on Sunday if it’s sunny.', 'Go before noon on Saturday.'], '土曜日 = 星期六. 雨でも means even if it rains.'),
      choice('stall-coupon', 'reading', 'この券は飲み物に使えますが、食べ物には使えません。', 'What can you get with this coupon?', ['A drink', 'A snack', 'Either food or a drink'], '飲み物 is a drink; 使えません means you can’t use it.'),
    ],
  },
  listening: {
    base: [
      choice('stall-friend', 'listening', '私の友達です。', 'Who is being introduced?', ['A friend', 'An older brother', 'A teacher'], 'Listen for ともだち.'),
      choice('stall-where-work', 'listening', 'どこで働いていますか。', 'What did the host ask?', ['Where do you work?', 'Where are you from?', 'Can you repeat that?'], 'はたらく is to work.'),
    ],
    stretch: [
      choice('stall-visitor', 'listening', 'はじめまして。アレックスです。香港出身です。よろしくお願いします。', 'Which visitor badge should you give out?', ['Alex · Hong Kong', 'Alex · Tokyo', 'Yuki · Hong Kong'], 'Listen for a name, then a place.'),
      choice('stall-work-type', 'listening', 'どんな仕事をしていますか。', 'What detail is the host asking for?', ['What kind of work someone does', 'Where someone works', 'How someone gets to work'], 'どんな asks what kind.'),
    ],
  },
  speaking: {
    base: [say('stall-say-origin', 'どちらの出身ですか。', 'Pick a place for your character and say where they’re from.', '香港出身です。', 'Say the place and then 出身です.')],
    stretch: [say('stall-say-reason', 'どうして日本語を勉強していますか。', 'Give one reason your character is studying Japanese. A short answer is fine.', '日本語で話したいからです。', 'からです can end a reason.')],
  },
}

const dayThree = {
  kana: {
    base: [
      choice('lantern-repeat-ko', 'kana', 'こ', 'Do you remember this sound from the gate?', ['ko', 'ki', 'ka'], 'It’s in the か row.'),
      choice('lantern-shi', 'kana', 'し', 'Find the sound on a new lantern.', ['shi', 'sa', 'su'], 'The sound starts with sh.'),
    ],
    stretch: [
      choice('lantern-repeat-ko-plus', 'kana', 'こ', 'Match the hiragana from the gate to its katakana.', ['コ', 'カ', 'キ'], 'The two signs sound the same.'),
      choice('lantern-kata-nu', 'kana', 'ヌ', 'Decode the new katakana sign.', ['nu', 'me', 'ne'], 'It starts with an n sound.'),
    ],
  },
  reading: {
    base: [
      choice('lantern-yokohama', 'reading', '横浜に住んでいます。', 'What does the helper’s note say?', ['I live in Yokohama.', 'I work in Yokohama.', 'I’m from Tokyo.'], '住んでいます means lives in.'),
      choice('lantern-brother', 'reading', '兄も学生です。', 'Who is a student too?', ['My older brother', 'My older sister', 'My friend'], '兄 means older brother.'),
    ],
    stretch: [
      choice('lantern-closing', 'reading', '受付は午後三時に閉まります。スタンプを三つ集めた人は、閉まる前に受付へ来てください。', 'You have three stamps. What should you do?', ['Go to the desk before 3 p.m.', 'Wait until the desk closes.', 'Go to the desk after dark.'], '前に means before. 閉まる means close.'),
      choice('lantern-lost', 'reading', '落とし物は入口ではなく、案内所に届けてください。', 'Where should you take the lost item?', ['The information desk', 'The entrance', 'The food stall'], 'ではなく means “rather than”. 案内所 is the information desk.'),
    ],
  },
  listening: {
    base: [
      choice('lantern-live', 'listening', '横浜に住んでいます。', 'Which message did you hear?', ['I live in Yokohama.', 'I work in Yokohama.', 'I live in Tokyo.'], 'Listen for よこはま and すんでいます.'),
      choice('lantern-again', 'listening', 'すみません、もう一度お願いします。', 'What does the visitor need?', ['Please say it again.', 'Please write it down.', 'Please speak in English.'], 'もう一度 means one more time.'),
    ],
    stretch: [
      choice('lantern-slowly', 'listening', 'もう少しゆっくり話していただけますか。', 'How can you help the visitor?', ['Speak a little more slowly.', 'Switch to English.', 'Say it louder.'], 'ゆっくり means slowly.'),
      choice('lantern-english', 'listening', '英語で説明してもよろしいでしょうか。', 'What is the guide asking permission to do?', ['Explain it in English.', 'Ask another question.', 'Read the sign aloud.'], 'Listen for えいご, English.'),
    ],
  },
  speaking: {
    base: [say('lantern-say-again', 'どちらの出身ですか。', 'Pretend you didn’t catch the question. Ask the host to say it again in Japanese.', 'すみません、もう一度お願いします。', 'Use the chunk もう一度. You’re asking to hear it one more time.')],
    stretch: [say('lantern-say-slowly', '毎日、何をしますか。', 'Ask the host to speak more slowly. If a partner is there, answer after they repeat the question.', 'もう少しゆっくり話していただけますか。', 'Try using ゆっくり with a polite request.')],
  },
}

const followUps = [dayTwo, dayThree] as const
export const festivalMissions = [
  { title: '🎟️ Open the festival gate', story: 'Meet the host, read two signs and pick up your first stamp.' },
  { title: '🏮 Find the right stall', story: 'Read the stalls’ clues and listen for the detail that tells you where to go.' },
  { title: '🎐 Help a visitor', story: 'Follow a new clue, help a visitor and light the festival lantern.' },
]

const allClues = [...dayOne, ...followUps.flatMap(day => festivalSkills.flatMap(skill => [...day[skill].base, ...day[skill].stretch]))]
export const festivalClues = new Map(allClues.map(clue => [clue.id, clue]))

export function festivalDeck(mission: number, stretch: ReadonlySet<FestivalSkill>) {
  const day = followUps[mission - 1]
  return (day ? festivalSkills.flatMap<FestivalClue>(skill => day[skill][stretch.has(skill) ? 'stretch' : 'base']) : dayOne).map(clue => clue.id)
}
