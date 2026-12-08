import type { Activity } from './curriculum.ts'

export type Phrase = readonly [japanese: string, romaji: string, english: string, cantonese: string]
type Word = readonly [id: string, ...Phrase]
type Question = { japanese: string; choices: readonly [correct: string, ...distractors: string[]] }
export type StudyExpectation = { focus: string; enough: string; later: string }
const alexIntroduction: Phrase = [
  '私{わたし}はアレックスです。', 'Watashi wa Arekkusu desu.', 'I’m Alex. Substitute your own name.', '我係 Alex。',
]
const hongKongOrigin: Phrase = [
  '香港{ほんこん}出身{しゅっしん}です。', 'Honkon shusshin desu.', 'I’m from Hong Kong. Substitute your own origin.', '我來自香港。',
]
const yokohamaHome: Phrase = ['横浜{よこはま}に住{す}んでいます。', 'Yokohama ni sunde imasu.', 'I live in Yokohama.', '我住喺橫濱。']
const tokyoWork: Phrase = ['東京{とうきょう}で働{はたら}いています。', 'Tōkyō de hataraite imasu.', 'I work in Tokyo.', '我喺東京返工。']
const sisterIsAlsoAStudent: Phrase = ['姉{あね}も学生{がくせい}です。', 'Ane mo gakusei desu.', 'My older sister is a student too.', '我家姐都係學生。']
const introduceFriend: Phrase = ['私{わたし}の友達{ともだち}です。', 'Watashi no tomodachi desu.', 'This is my friend.', '呢位係我朋友。']

export type Lesson = {
  day: number
  version: number
  title: string
  objectives: string[]
  guide: {
    summary: string
    memoryTitle: string
    memoryTip: string
    expectations: Record<Activity | 'reading', StudyExpectation>
    priorityWords: string[]
  }
  kanaRows: number[]
  readingTip: string
  vocabulary: Word[]
  phrases: Phrase[]
  grammar: { title: string; explanation: string; prompt: string; answer: Phrase; guidedName?: boolean }
  reading: Question
  listening: Question
  speaking: string
  speakingModels: readonly { label: string; phrase: Phrase }[]
  friendTopic: string
  friendQuestions: string[]
  interviewId: string
  interviewModel: Phrase
}

export const lessonId = (day: number) => `day-${String(day).padStart(3, '0')}`
// The earlier Day 1 job prompt used grammar-day-001. Keep those recorded
// attempts separate from recall of the new name frame.
export const grammarId = (day: number) => day === 1 ? 'grammar-day-001-name' : `grammar-${lessonId(day)}`

export const interviewBank: Record<string, { label: string; japanese: string; english: string }> = {
  'intro': { label: 'Introduce yourself', japanese: '自己紹介{じこしょうかい}をお願{ねが}いします。', english: 'Please introduce yourself.' },
  'work': { label: 'Describe your work', japanese: 'どんな仕事{しごと}をしていますか。', english: 'What kind of work do you do?' },
  'why': { label: 'Explain your motivation', japanese: 'どうして日本語{にほんご}を勉強{べんきょう}していますか。', english: 'Why are you studying Japanese?' },
  'daily': { label: 'Describe a routine', japanese: '毎日{まいにち}、何{なに}をしますか。', english: 'What do you do every day?' },
  'hobbies': { label: 'Talk about a hobby', japanese: '趣味{しゅみ}は何{なん}ですか。', english: 'What are your hobbies?' },
  'origin': { label: 'Give your origin', japanese: 'どちらの出身{しゅっしん}ですか。', english: 'Where are you from?' },
  'repeat': { label: 'Ask for repetition', japanese: 'すみません、もう一度{いちど}お願{ねが}いします。', english: 'Sorry, could you say that again?' },
  'slower': { label: 'Ask for slower speech', japanese: 'もう少{すこ}しゆっくり話{はな}していただけますか。', english: 'Could you speak a little more slowly?' },
  'english': { label: 'Ask to switch to English', japanese: '英語{えいご}で説明{せつめい}してもよろしいでしょうか。', english: 'May I explain in English?' },
}

export const lessons: Lesson[] = [
  {
    day: 1, version: 1, title: 'Introducing yourself',
    objectives: ['Recognize and say the five vowel kana.', 'Understand and give your name and origin.', 'Identify one spoken introduction question without reading it.'],
    guide: {
      summary: 'Learn the five hiragana vowels and give a two-part introduction: your name and where you’re from.',
      memoryTitle: 'Use familiar kanji as meaning cues',
      memoryTip: 'You may already know what 出身 means. Learn its Japanese sound, しゅっしん. Say it from the meaning, check the reading, then try again after two other cards. Keep furigana on; try with romaji off after the first pass.',
      expectations: {
        kana: { focus: 'See あ・い・う・え・お and say their sounds.', enough: 'Get 4 of 5 right in random order with romaji hidden or covered during practice. Then try あい and うえ aloud.', later: 'Writing the characters from memory or learning the rest of the alphabet.' },
        vocabulary: { focus: 'Recall the Japanese sounds for name, Hong Kong, and origin.', enough: 'From the meaning, say each of the three focus words once before revealing it. Retry the ones you missed.', later: 'Writing the kanji or recalling all five words perfectly.' },
        grammar: { focus: 'Keep the sentence shape. Change just the name.', enough: 'Listen to the example, repeat it, then read the same sentence with your name. Keep the model in front of you.', later: 'Writing from memory, translating a new sentence, or learning the grammar terms.' },
        listening: { focus: 'Understand the gist of one spoken introduction question.', enough: 'Choose the meaning by ear before seeing the text. A replay is fine; one key word may be enough. Then echo a short bit of the model.', later: 'Writing it in kana, catching every syllable, or copying the pitch perfectly.' },
        speaking: { focus: 'Give your name and where you’re from.', enough: 'Say two short answers. Try without reading; a brief prompt or a pause is fine. Record how much help you used.', later: 'Giving a polished speech or answering the optional question about where you live.' },
        interview: { focus: 'Practise a short, truthful self-introduction.', enough: 'Say your name and origin once aloud. Add a greeting or closing if ready, then do the reading check and log your time.', later: 'Memorizing the full model or sounding fluent.' },
        reading: { focus: 'Read for meaning: identify the name and place of origin.', enough: 'Choose the meaning that matches both. Furigana is fine.', later: 'Reading aloud fluently or writing the sentence from memory.' },
      },
      priorityWords: ['namae', 'honkon', 'shusshin'],
    },
    kanaRows: [0],
    readingTip: 'Say each vowel once. Then read あい and うえ without looking at the Latin letters. Keep each sound short and clear; う is less rounded than English “oo”.',
    vocabulary: [
      ['watashi', '私{わたし}', 'watashi', 'I / me', '我'],
      ['honkon', '香港{ほんこん}', 'Honkon', 'Hong Kong', '香港'],
      ['namae', '名前{なまえ}', 'namae', 'name', '名'],
      ['shusshin', '出身{しゅっしん}', 'shusshin', 'origin / where someone is from', '出身／來自'],
      ['nihongo', '日本語{にほんご}', 'nihongo', 'Japanese language', '日文'],
    ],
    phrases: [
      ['はじめまして。', 'Hajimemashite.', 'Nice to meet you.', '初次見面。'],
      alexIntroduction,
      hongKongOrigin,
      ['よろしくお願{ねが}いします。', 'Yoroshiku onegaishimasu.', 'Pleased to meet you. A polite closing to an introduction.', '請多多指教。'],
    ],
    grammar: {
      title: 'Say your name using a sentence frame',
      explanation: 'Cantonese puts 係 before the name in 我係 Alex. Japanese puts the polite ending です (desu) after the name. Start with 私は (watashi wa), which tells the listener you’re talking about yourself. Here は sounds like wa.',
      prompt: 'Say “I’m Alex” using the frame 私は［name］です. Alex is アレックス (Arekkusu).',
      answer: alexIntroduction,
      guidedName: true,
    },
    reading: { japanese: '私{わたし}はアレックスです。　香港{ほんこん}出身{しゅっしん}です。', choices: ['I’m Alex and I’m from Hong Kong.', 'I’m from Japan and I work in Hong Kong.', 'I live in Hong Kong and I’m studying Japanese.'] },
    listening: { japanese: 'どちらの出身{しゅっしん}ですか。', choices: ['Where are you from?', 'What is your name?', 'What kind of work do you do?'] },
    speaking: 'Repeat the two short answers, then swap in your own name and where you’re from. Answer the same two questions with a partner or voice tutor. Save the question about where you live for Day 2.',
    speakingModels: [{ label: 'Say your name', phrase: alexIntroduction }, { label: 'Say where you’re from', phrase: hongKongOrigin }],
    friendTopic: '名前と出身',
    friendQuestions: ['お名前は何ですか？', 'どちらの出身ですか？', 'どこに住んでいますか？（余裕があれば）'],
    interviewId: 'intro',
    interviewModel: ['はじめまして。アレックスです。香港{ほんこん}出身{しゅっしん}です。よろしくお願{ねが}いします。', 'Hajimemashite. Arekkusu desu. Honkon shusshin desu. Yoroshiku onegaishimasu.', 'Nice to meet you. I’m Alex. I’m from Hong Kong. Pleased to meet you.', '初次見面。我係 Alex。我來自香港。請多多指教。'],
  },
  {
    day: 2, version: 1, title: 'Where you live and work',
    objectives: ['Read the K row and review the vowels.', 'Say where you live and where you work using two set phrases.'],
    guide: {
      summary: 'Add the K row and learn to answer two everyday questions: where you live and where you work.',
      memoryTitle: 'One Cantonese 喺, two Japanese patterns',
      memoryTip: 'Practise に住んでいます for where you live and で働いています for where you work. Say each with a real place, then swap in a different one. Keep each particle attached to its verb as you practise.',
      expectations: {
        kana: { focus: 'See か・き・く・け・こ and say their sounds.', enough: 'Get 4 of 5 new kana right in random order. Refresh the vowels and try sounding out いけ or こえ.', later: 'Writing kana from memory or reading long words quickly.' },
        vocabulary: { focus: 'Recall the Japanese sounds for Yokohama, Tokyo, and work.', enough: 'Say each of the three focus words from its meaning. Then use one place in a short sentence.', later: 'Writing the kanji or memorizing every new word.' },
        grammar: { focus: 'Keep the particle attached to its verb: に住んでいます and で働いています.', enough: 'Use the same city in a “live” sentence and a “work” sentence. Say each with the matching particle.', later: 'Learning all uses of に and で or conjugating the verbs yourself.' },
        listening: { focus: 'Work out whether the speaker is asking about living or working.', enough: 'Listen without text and choose the meaning. Listen for the verb; a replay is fine. Try echoing one short phrase afterward.', later: 'Transcribing the question or understanding every word on the first listen.' },
        speaking: { focus: 'Answer where you live and where you work.', enough: 'Say one short answer for each question. Have someone mix them up, or mix the prompts yourself. A brief cue is fine.', later: 'Giving your full address or explaining your job responsibilities.' },
        interview: { focus: 'Give one true fact about your work.', enough: 'Say one short sentence with a real detail. Do the reading check and save your actual minutes.', later: 'Memorizing the example job or a long career introduction.' },
        reading: { focus: 'Use the place and the verb to work out what the sentence says.', enough: 'Choose the matching meaning, using furigana if needed.', later: 'Reading all the kanji without help or translating word for word.' },
      },
      priorityWords: ['yokohama', 'tokyo', 'shigoto'],
    },
    kanaRows: [1],
    readingTip: 'Spend 3 minutes on yesterday’s vowels, 7 on か き く け こ, and 5 on short words and the kana check. Try いけ (pond), こえ (voice) and かお (face). Sound out each kana before checking the meaning.',
    vocabulary: [
      ['yokohama', '横浜{よこはま}', 'Yokohama', 'Yokohama', '橫濱'],
      ['tokyo', '東京{とうきょう}', 'Tōkyō', 'Tokyo', '東京'],
      ['shigoto', '仕事{しごと}', 'shigoto', 'work / job', '工作'],
      ['kaisha', '会社{かいしゃ}', 'kaisha', 'company', '公司'],
      ['doko', 'どこ', 'doko', 'where', '邊度'],
    ],
    phrases: [yokohamaHome, tokyoWork],
    grammar: {
      title: 'Place に住んでいます / place で働いています',
      explanation: 'Learn these two chunks as units. に marks the place you live in with 住んでいます; で marks the place where the action 働いています happens. Cantonese 喺 can cover both situations. Keep the two Japanese particles distinct.',
      prompt: 'Say the practice sentence “I live in Tokyo.” Then use で to say where you work.',
      answer: ['東京{とうきょう}に住{す}んでいます。', 'Tōkyō ni sunde imasu.', 'I live in Tokyo.', '我住喺東京。'],
    },
    reading: { japanese: '横浜{よこはま}に住{す}んでいます。', choices: ['I live in Yokohama.', 'I work in Yokohama.', 'I’m from Yokohama.'] },
    listening: { japanese: 'どこで働{はたら}いていますか。', choices: ['Where do you work?', 'Where are you from?', 'Where do you live?'] },
    speaking: 'Say both answers with real places, then swap in fictional cities. Have your partner ask where you live or work in random order. Listen for 住んでいます versus 働いています, then answer without the model.',
    speakingModels: [{ label: 'Say where you live', phrase: yokohamaHome }, { label: 'Say where you work', phrase: tokyoWork }],
    friendTopic: '住んでいる場所と働いている場所',
    friendQuestions: ['どこに住んでいますか？', 'どこで働いていますか？', '横浜に住んでいますか？'],
    interviewId: 'work',
    interviewModel: ['営業{えいぎょう}の仕事{しごと}をしています。', 'Eigyō no shigoto o shite imasu.', 'I work in sales. Learn this as a chunk and substitute a field that is true for you.', '我做銷售工作。'],
  },
  {
    day: 3, version: 1, title: 'Family and personal information',
    objectives: ['Read the S row, including し.', 'Use の to connect nouns and も to say “also”.'],
    guide: {
      summary: 'Add the S row and build short sentences about people using の (“my”) and も (“also”).',
      memoryTitle: 'Use 嘅 and 都 as quick prompts',
      memoryTip: 'Try 私の家族 from 我嘅屋企人 and も from the idea of 都. Change the person and say a new sentence before looking at the model. The substitutions show whether you remember the pattern.',
      expectations: {
        kana: { focus: 'See さ・し・す・せ・そ and say their sounds. Remember し is shi.', enough: 'Get 4 of 5 new kana right in random order. Try one short word, such as すし or かさ.', later: 'Reading every kana instantly or writing the whole row from memory.' },
        vocabulary: { focus: 'Recall the Japanese sounds for family, friend, and student.', enough: 'Say the three focus words from their meanings. Use one in a short phrase.', later: 'Memorizing all the Japanese words for relatives or writing their kanji.' },
        grammar: { focus: 'Use の to connect nouns and も for “also.”', enough: 'Say one “my …” phrase with の and one “also” sentence with も. Change the person to make it your own.', later: 'Learning every use of の or all the polite terms for family.' },
        listening: { focus: 'Pick out the familiar person word and get the meaning.', enough: 'Choose the meaning before seeing the text. A replay is fine. Then echo a short part of the model.', later: 'Writing down the sentence or catching every sound.' },
        speaking: { focus: 'Use の and も to describe people.', enough: 'Say one phrase with の and one sentence with も. Try a Day 2 answer again if you have time.', later: 'Sharing real family details or giving a full family introduction.' },
        interview: { focus: 'Give one short, honest reason for learning Japanese.', enough: 'Say one reason aloud, using the model as a cue if needed. Then do the reading check and save.', later: 'Learning the full grammar of から or memorizing a longer interview answer.' },
        reading: { focus: 'Look for who is being described and what も adds.', enough: 'Choose the matching meaning. Furigana is fine.', later: 'Writing the sentence or translating each word separately.' },
      },
      priorityWords: ['kazoku', 'tomodachi', 'gakusei'],
    },
    kanaRows: [2],
    readingTip: 'Spend 3 minutes mixing vowels and K-row kana, 7 on さ し す せ そ, and 5 on short words and the kana check. Notice し is shi. Read すし (sushi), いす (chair) and かさ (umbrella).',
    vocabulary: [
      ['kazoku', '家族{かぞく}', 'kazoku', 'family', '家人'],
      ['ani', '兄{あに}', 'ani', 'my older brother', '我哥哥'],
      ['ane', '姉{あね}', 'ane', 'my older sister', '我家姐'],
      ['tomodachi', '友達{ともだち}', 'tomodachi', 'friend', '朋友'],
      ['gakusei', '学生{がくせい}', 'gakusei', 'student', '學生'],
    ],
    phrases: [
      ['私{わたし}の家族{かぞく}です。', 'Watashi no kazoku desu.', 'This is my family.', '呢啲係我嘅屋企人。'],
      sisterIsAlsoAStudent,
    ],
    grammar: {
      title: 'Noun の noun / noun も',
      explanation: 'の connects two nouns: 私の家族 is “my family”, like 我嘅家人. も adds “too” or “also”, like 都; in this sentence it replaces は. Use 兄 and 姉 for your own older siblings when speaking to other people. You may hear お兄さん or お姉さん when someone asks about yours.',
      prompt: 'In a fictional example, say “My friend is a student too.”',
      answer: ['友達{ともだち}も学生{がくせい}です。', 'Tomodachi mo gakusei desu.', 'My friend is a student too.', '我朋友都係學生。'],
    },
    reading: { japanese: '兄{あに}も学生{がくせい}です。', choices: ['My older brother is a student too.', 'My friend is a student.', 'This is my older sister.'] },
    listening: { japanese: introduceFriend[0], choices: ['This is my friend.', 'I’m a student too.', 'This is my family.'] },
    speaking: 'Introduce an imaginary person with の, then use も to say someone is also a student. If you have time, answer a question about where you live without the model.',
    speakingModels: [{ label: 'Introduce a friend', phrase: introduceFriend }, { label: 'Say someone is a student too', phrase: sisterIsAlsoAStudent }],
    friendTopic: '家族や友達の紹介（架空の設定でも可）',
    friendQuestions: ['この人は誰ですか？', 'お兄さんも学生ですか？', 'ご家族はどこに住んでいますか？（余裕があれば）'],
    interviewId: 'why',
    interviewModel: ['日本語{にほんご}で話{はな}したいからです。', 'Nihongo de hanashitai kara desu.', 'Because I want to speak in Japanese. Practise this as one answer if it matches your reason.', '因為我想用日文溝通。'],
  },
]

export function japaneseText(annotated: string) {
  return annotated.replace(/\{[^}]+\}/g, '')
}

export function friendSheet(lesson: Lesson) {
  const questions = lesson.friendQuestions.map((question, index) => `${index + 1}．${question}`).join('\n')
  return `日本語の会話練習（５〜１０分）\nテーマ：${lesson.friendTopic}\n\n日本語の勉強を始めたばかりです。簡単な会話の練習に付き合ってもらえると嬉しいです。\n\n次の質問を一つずつ、ゆっくり聞いて、答えるまで少し待ってください。分からない場合はもう一度ゆっくり言うか、言い換えてください。それでも難しければ、英語で説明しても大丈夫です。\n\n${questions}\n\n最後に、①聞き取れた質問、②助けが必要だったところ、③発音で気になったことを一つか二つ教えてください。よろしくお願いします！`
}
