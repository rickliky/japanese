import type { Phrase } from './lessons.ts'

type SentenceExample = { action: Phrase; sentence: Phrase }
export type SentencePattern = {
  id: string
  title: string
  frame: string
  explanation: string
  casual: string
  examples: readonly [SentenceExample, SentenceExample, SentenceExample]
  question: Phrase
}

export const sentencePatterns: readonly SentencePattern[] = [
  {
    id: 'like-doing',
    title: 'Say what you like doing',
    frame: '［action］のが好{す}きです',
    explanation: 'Keep the verb in its dictionary form. の turns the action into something you can talk about; が marks it as what you like. Think of Cantonese 鍾意 + 做某件事, but put the action first in Japanese.',
    casual: 'With friends you might hear のが好き without です. Use the full form when you’re meeting someone for the first time.',
    examples: [
      {
        action: ['卓球{たっきゅう}をする', 'takkyū o suru', 'Play table tennis', '打乒乓波'],
        sentence: ['卓球{たっきゅう}をするのが好{す}きです。', 'Takkyū o suru no ga suki desu.', 'I like playing table tennis.', '我鍾意打乒乓波。'],
      },
      {
        action: ['音楽{おんがく}を聞{き}く', 'ongaku o kiku', 'Listen to music', '聽音樂'],
        sentence: ['音楽{おんがく}を聞{き}くのが好{す}きです。', 'Ongaku o kiku no ga suki desu.', 'I like listening to music.', '我鍾意聽音樂。'],
      },
      {
        action: ['映画{えいが}を見{み}る', 'eiga o miru', 'Watch films', '睇戲'],
        sentence: ['映画{えいが}を見{み}るのが好{す}きです。', 'Eiga o miru no ga suki desu.', 'I like watching films.', '我鍾意睇戲。'],
      },
    ],
    question: ['休{やす}みの日{ひ}は何{なに}をするのが好{す}きですか？', 'Yasumi no hi wa nani o suru no ga suki desu ka?', 'What do you like doing on your days off?', '放假嗰陣你鍾意做啲咩？'],
  },
  {
    id: 'want-to-do',
    title: 'Say what you want to do',
    frame: '［action with verb stem］たいです',
    explanation: 'Use the part before ます: します → し, 聞きます → 聞き, 見ます → 見. Then add たいです. Think of Cantonese 想, but put たい after the Japanese verb stem.',
    casual: 'With friends you might hear just たい. The です makes the sentence polite.',
    examples: [
      {
        action: ['卓球{たっきゅう}をし…', 'takkyū o shi…', 'Play table tennis', '打乒乓波'],
        sentence: ['卓球{たっきゅう}をしたいです。', 'Takkyū o shitai desu.', 'I want to play table tennis.', '我想打乒乓波。'],
      },
      {
        action: ['音楽{おんがく}を聞{き}き…', 'ongaku o kiki…', 'Listen to music', '聽音樂'],
        sentence: ['音楽{おんがく}を聞{き}きたいです。', 'Ongaku o kikitai desu.', 'I want to listen to music.', '我想聽音樂。'],
      },
      {
        action: ['映画{えいが}を見{み}…', 'eiga o mi…', 'Watch a film', '睇戲'],
        sentence: ['映画{えいが}を見{み}たいです。', 'Eiga o mitai desu.', 'I want to watch a film.', '我想睇戲。'],
      },
    ],
    question: ['今度{こんど}の休{やす}みは何{なに}をしたいですか？', 'Kondo no yasumi wa nani o shitai desu ka?', 'What do you want to do on your next day off?', '下次放假你想做啲咩？'],
  },
]

export const sentencePracticeAudio = sentencePatterns.flatMap(pattern => [
  ...pattern.examples.map(({ sentence }) => sentence[0]), pattern.question[0],
])
