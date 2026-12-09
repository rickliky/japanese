export const wordProblemsSource = 'https://www.homeschoolmath.net/teaching/teach-solve-word-problems.php'

type Quantity = { label: string; value: string }
type Choice = { text: string; feedback?: string }
type Problem = {
  id: string; title: string; story: string; task: string
  hint: string; relationship: string; quantities: Quantity[]; solution: string
}
export type MathsProblem = Problem & (
  | { kind: 'choice'; answer: number; choices: Choice[] }
  | { kind: 'number'; answer: number; unit: string }
)
export type MathsMission = {
  id: string; title: string; goal: string; example: Problem; problems: MathsProblem[]
}

export const mathsMissions: MathsMission[] = [
  {
    id: 'parts', title: 'Parts and totals', goal: 'Name the parts and the whole, even when a part is missing.',
    example: {
      id: 'parts-example', title: 'The missing stickers',
      story: 'A page has room for 18 stickers. It already has 11. How many spaces are empty?',
      task: 'Look for two parts that make up one total.',
      hint: 'Filled spaces and empty spaces together make the whole page.',
      relationship: 'Filled + empty = capacity',
      quantities: [{ label: 'Filled spaces', value: '11' }, { label: 'Empty spaces', value: '?' }, { label: 'Capacity', value: '18' }],
      solution: 'Let x be the empty spaces. 11 + x = 18, so x = 7. Check: 11 filled + 7 empty = 18 spaces.',
    },
    problems: [
      {
        id: 'parts-seats', title: 'Two rows on a bus', kind: 'choice', answer: 1,
        story: 'Two rows have 17 seats altogether. The first row has 9 seats. Let x be the seats in the second row.',
        task: 'Which equation shows how the two rows make the total?',
        hint: 'Which number names the whole? Put the two parts together on the other side.',
        relationship: 'First row + second row = all seats',
        quantities: [{ label: 'First row', value: '9' }, { label: 'Second row', value: 'x' }, { label: 'All seats', value: '17' }],
        choices: [
          { text: '17 + 9 = x', feedback: '17 already includes the first row. Adding 9 counts it twice.' },
          { text: '9 + x = 17' },
          { text: '9 − x = 17', feedback: 'Removing one row from another cannot describe the rows together.' },
        ],
        solution: '9 + x = 17. Subtract 9 from both sides: x = 8. Check: 9 + 8 = 17.',
      },
      {
        id: 'parts-books', title: 'Packing library books', kind: 'number', answer: 14, unit: 'books',
        story: 'One box holds 23 books in all. There are 9 picture books and the rest are novels.',
        task: 'How many novels are in the box?',
        hint: 'Write the whole as two parts, then take away the part you know.',
        relationship: 'Picture books + novels = books in the box',
        quantities: [{ label: 'Picture books', value: '9' }, { label: 'Novels', value: '?' }, { label: 'Total', value: '23' }],
        solution: '9 + x = 23, so x = 23 − 9 = 14 novels. Check: 9 + 14 = 23 books.',
      },
      {
        id: 'parts-pattern', title: 'Switch the unknown', kind: 'choice', answer: 0,
        story: 'A tray has 8 red counters and 6 blue counters. Unlike the first two problems, the total is missing.',
        task: 'If t is the total, which equation matches?',
        hint: 'The whole is now unknown. The relationship between the parts has not changed.',
        relationship: 'Red counters + blue counters = all counters',
        quantities: [{ label: 'Red', value: '8' }, { label: 'Blue', value: '6' }, { label: 'All counters', value: 't' }],
        choices: [{ text: '8 + 6 = t' }, { text: '8 + t = 6' }, { text: 't + 6 = 8' }],
        solution: 'The two known parts make the unknown whole: 8 + 6 = t, so t = 14.',
      },
    ],
  },
  {
    id: 'change', title: 'Before, change, after', goal: 'Set up one- and two-step changes. Work backwards to find a starting amount.',
    example: {
      id: 'change-example', title: 'Before the refill',
      story: 'A jug holds 9 cups after 4 cups are poured in. How much was in it before?',
      task: 'Write what happened in time order before solving.',
      hint: 'The story describes adding water. To undo that change, subtract.',
      relationship: 'Before + poured in = after',
      quantities: [{ label: 'Before', value: 'b' }, { label: 'Poured in', value: '4' }, { label: 'After', value: '9' }],
      solution: 'b + 4 = 9. Undo the add by subtracting 4: b = 5 cups. Check: 5 + 4 = 9.',
    },
    problems: [
      {
        id: 'change-ribbon', title: 'Cutting ribbon', kind: 'choice', answer: 2,
        story: 'A piece of ribbon is 65 cm long after 15 cm is cut off. Let r be the original length in centimetres.',
        task: 'Which pair of equations describes the same ribbon?',
        hint: 'Cutting makes it shorter. In one equation show the cut; in the other put the piece back.',
        relationship: 'Original − cut = remaining',
        quantities: [{ label: 'Original', value: 'r' }, { label: 'Cut', value: '15 cm' }, { label: 'Remaining', value: '65 cm' }],
        choices: [
          { text: '65 − 15 = r and r + 15 = 65', feedback: 'These make the original shorter than the remaining ribbon.' },
          { text: '15 − r = 65 and 65 + r = 15' },
          { text: 'r − 15 = 65 and 65 + 15 = r' },
        ],
        solution: 'r − 15 = 65 describes cutting. 65 + 15 = r describes rebuilding the original. Both give r = 80 cm.',
      },
      {
        id: 'change-stall', title: 'A food stall budget', kind: 'choice', answer: 0,
        story: 'A stall collects ¥3,000. It pays ¥620 for cups and ¥850 for ingredients. Let y be the money left.',
        task: 'Which equation models both payments?',
        hint: 'The purchase order does not change the answer. Both payments reduce the amount collected.',
        relationship: 'Collected − cups − ingredients = left',
        quantities: [{ label: 'Collected', value: '¥3,000' }, { label: 'Cups', value: '¥620' },
          { label: 'Ingredients', value: '¥850' }, { label: 'Left', value: 'y' }],
        choices: [{ text: '3,000 − (620 + 850) = y' }, { text: '3,000 − (850 − 620) = y' }, { text: '3,000 + 620 + 850 = y' }],
        solution: 'The payments total ¥1,470. Subtract both: 3,000 − 1,470 = ¥1,530. Check: 1,530 + 620 + 850 = 3,000.',
      },
      {
        id: 'change-coins', title: 'Rebuild the starting balance', kind: 'number', answer: 1200, unit: 'yen',
        story: 'After spending ¥370 at one shop and ¥180 at another, you have ¥650 left.',
        task: 'How much money did you have before shopping?',
        hint: 'To undo the two payments, add both back to the amount left.',
        relationship: 'Starting money − first payment − second payment = money left',
        quantities: [{ label: 'Starting', value: '?' }, { label: 'First payment', value: '¥370' },
          { label: 'Second payment', value: '¥180' }, { label: 'Left', value: '¥650' }],
        solution: 'x − 370 − 180 = 650, so x = 650 + 180 + 370 = ¥1,200. Check: 1,200 − 370 − 180 = 650.',
      },
    ],
  },
  {
    id: 'compare', title: 'Compare two amounts', goal: 'Find the reference amount before using phrases like “more than” and “twice as many”.',
    example: {
      id: 'compare-example', title: 'Scores at practice',
      story: 'The Blue team scored 5 more points than the Green team. Blue scored 23. How many did Green score?',
      task: 'Start with the team being compared to.',
      hint: 'The words “5 more” tell you how to get from Green to Blue, not how to solve for Green.',
      relationship: 'Green + difference = Blue',
      quantities: [{ label: 'Green', value: 'g' }, { label: 'Difference', value: '5' }, { label: 'Blue', value: '23' }],
      solution: 'g + 5 = 23, so g = 18 points. Check: 18 + 5 = 23. The word “more” did not mean you had to add to solve.',
    },
    problems: [
      {
        id: 'compare-trails', title: 'Which route is shorter?', kind: 'choice', answer: 1,
        story: 'The riverside route is 3 km shorter than the hill route. The riverside route is 8 km. Let h be the hill route’s length.',
        task: 'Which equation represents the comparison?',
        hint: 'Start with the hill route and take 3 off to reach the riverside distance.',
        relationship: 'Hill route − difference = riverside route',
        quantities: [{ label: 'Hill route', value: 'h' }, { label: 'Difference', value: '3 km' }, { label: 'Riverside route', value: '8 km' }],
        choices: [{ text: '8 − 3 = h', feedback: 'This makes the hill route shorter, but the riverside route is shorter.' },
          { text: 'h − 3 = 8' }, { text: 'h + 3 = 8' }],
        solution: 'h − 3 = 8. The hill route is 8 + 3 = 11 km. Check: 11 − 3 = 8.',
      },
      {
        id: 'compare-shelves', title: 'Twice as many games', kind: 'choice', answer: 2,
        story: 'The top shelf has twice as many games as the bottom shelf. The top shelf has 18. Let b be the games on the bottom shelf.',
        task: 'Choose the equation that describes the shelf relationship.',
        hint: 'Imagine two copies of the bottom shelf. Together they match the top shelf.',
        relationship: '2 × bottom shelf = top shelf',
        quantities: [{ label: 'Bottom', value: 'b' }, { label: 'Copies of bottom', value: '2' }, { label: 'Top', value: '18' }],
        choices: [{ text: 'b + 2 = 18', feedback: 'Twice means two copies of the whole amount, not two more games.' },
          { text: '2 × 18 = b' }, { text: '2 × b = 18' }],
        solution: '2b = 18, so b = 9 games. Check: twice 9 is 18.',
      },
      {
        id: 'compare-climbing', title: 'Climbing wall points', kind: 'number', answer: 8, unit: 'points',
        story: 'A team earns 4 more than twice its warm-up score during the final. The final score is 20 points.',
        task: 'How many points did the team score in the warm-up?',
        hint: 'Build the final from the warm-up: double first, then add 4. Undo those steps in reverse order.',
        relationship: '2 × warm-up + 4 = final',
        quantities: [{ label: 'Warm-up', value: 'w' }, { label: 'Bonus', value: '4 points' }, { label: 'Final', value: '20 points' }],
        solution: '2w + 4 = 20. Subtract 4, then divide by 2: w = 8. Check: 2 × 8 + 4 = 20.',
      },
    ],
  },
  {
    id: 'groups', title: 'Equal groups and rates', goal: 'Connect total, number of groups, and amount per group. Notice fixed fees.',
    example: {
      id: 'groups-example', title: 'Counting shuttlecocks',
      story: 'There are 36 shuttlecocks in 6 identical tubes. How many are in each tube?',
      task: 'Label the number of groups separately from the size of a group.',
      hint: 'Show the six equal groups with six copies of the unknown.',
      relationship: 'Tubes × shuttlecocks per tube = all shuttlecocks',
      quantities: [{ label: 'Tubes', value: '6' }, { label: 'Per tube', value: 'n' }, { label: 'Total', value: '36' }],
      solution: '6n = 36, so n = 6 shuttlecocks per tube. Check: 6 tubes × 6 per tube = 36.',
    },
    problems: [
      {
        id: 'groups-tickets', title: 'Tickets plus a booking fee', kind: 'choice', answer: 1,
        story: 'Each ticket costs ¥800. The whole order also has one ¥200 fee. You paid ¥3,400. Let t be the number of tickets.',
        task: 'Which equation charges the fee only once?',
        hint: 'Multiply only the price that applies to every ticket.',
        relationship: 'Tickets × price per ticket + one fee = total',
        quantities: [{ label: 'Tickets', value: 't' }, { label: 'Per ticket', value: '¥800' },
          { label: 'Order fee', value: '¥200' }, { label: 'Total', value: '¥3,400' }],
        choices: [{ text: '(800 + 200) × t = 3,400', feedback: 'This charges ¥200 for every ticket.' },
          { text: '800 × t + 200 = 3,400' }, { text: '800 × t − 200 = 3,400' }],
        solution: 'Subtract the single ¥200 fee, then divide ¥3,200 by ¥800 per ticket: t = 4. Check: 4 × 800 + 200 = 3,400.',
      },
      {
        id: 'groups-bikes', title: 'Bike hire', kind: 'number', answer: 3, unit: 'hours',
        story: 'A bike costs ¥350 to unlock and ¥240 per hour after that. The bill is ¥1,070.',
        task: 'How many hours was the bike hired for?',
        hint: 'First find the part of the bill that depends on the number of hours.',
        relationship: 'Unlock fee + hourly rate × hours = total bill',
        quantities: [{ label: 'Unlock', value: '¥350' }, { label: 'Per hour', value: '¥240' },
          { label: 'Hours', value: 'h' }, { label: 'Bill', value: '¥1,070' }],
        solution: '350 + 240h = 1,070. Subtract 350 and divide by 240: h = 3 hours. Check: 350 + 720 = 1,070.',
      },
      {
        id: 'groups-walk', title: 'Walking pace', kind: 'choice', answer: 2,
        story: 'At a steady pace you walk 2.4 km in 30 minutes. Let d be the distance in kilometres in 15 minutes.',
        task: 'Which equation uses a consistent time unit?',
        hint: 'Thirty minutes contains two 15-minute intervals. At a steady pace those intervals cover the same distance.',
        relationship: 'Number of equal intervals × distance per interval = total distance',
        quantities: [{ label: '15-minute intervals', value: '2' }, { label: 'Per interval', value: 'd km' }, { label: 'Total', value: '2.4 km' }],
        choices: [{ text: '15 × d = 2.4' }, { text: '2.4 × 2 = d' }, { text: '2 × d = 2.4' }],
        solution: '2d = 2.4, so d = 1.2 km in 15 minutes. Check: 1.2 km + 1.2 km = 2.4 km.',
      },
    ],
  },
  {
    id: 'story-lab', title: 'Story Lab', goal: 'Work the other way: find or invent a story that fits a given relationship.',
    example: {
      id: 'story-example', title: 'One equation, different stories',
      story: 'Start with 24 − 7 − 5 = r.',
      task: 'Keep the same roles for the numbers while changing what they measure.',
      hint: 'You need a starting amount, two amounts that leave, and a remainder.',
      relationship: 'Start − first removal − second removal = remainder',
      quantities: [{ label: 'Start', value: '24' }, { label: 'First removal', value: '7' },
        { label: 'Second removal', value: '5' }, { label: 'Remainder', value: 'r' }],
      solution: 'This could be muffins handed out in two batches or minutes spent on two chores. In either story, 24 − 7 − 5 leaves 12.',
    },
    problems: [
      {
        id: 'story-subtract', title: 'Cast the numbers', kind: 'choice', answer: 0,
        story: 'The equation is 32 − 9 − 6 = x.',
        task: 'Which story fits the role of every number and of x?',
        hint: '32 is the starting total. Both 9 and 6 must be removed from it.',
        relationship: 'Start − first removal − second removal = left',
        quantities: [{ label: 'Start', value: '32' }, { label: 'Removed', value: '9 and 6' }, { label: 'Left', value: 'x' }],
        choices: [{ text: 'There are 32 prize cards. Give out 9, then 6. Find the cards left.' },
          { text: 'There are 32 cards. Get 9 more and give away 6. Find the cards left.' },
          { text: 'Give out 9 cards and 6 cards. There are 32 left. Find the starting count.' }],
        solution: 'Only the first story starts with 32 and removes both 9 and 6. The answer is 17 cards left.',
      },
      {
        id: 'story-pairs', title: 'Same relationship, new setting', kind: 'choice', answer: 2,
        story: 'The equation is 4x + 3 = 27.',
        task: 'Which story uses x for the size of one group?',
        hint: 'Look for four equal groups and exactly three extras, with 27 altogether.',
        relationship: '4 × amount per group + extras = total',
        quantities: [{ label: 'Groups', value: '4' }, { label: 'Per group', value: 'x' },
          { label: 'Extras', value: '3' }, { label: 'Total', value: '27' }],
        choices: [{ text: 'There are 27 balls. Four go in each full bag and three are loose. Find x, the number of bags.',
          feedback: 'The equation fits that story, but there x is the number of groups, not the size of each group.' },
          { text: 'Four teams collect 3 tokens each. Find x, the tokens still needed to reach 27.' },
          { text: 'Four jars hold equally many coins. Three coins are loose. There are 27 in all. Find x, the coins per jar.' }],
        solution: 'In the jar story, x is the size of one group. 27 − 3 = 24 coins in jars; 24 ÷ 4 = 6 per jar.',
      },
      {
        id: 'story-check', title: 'Find a story for the rearranged equation', kind: 'choice', answer: 1,
        story: 'A friend rewrites x + 12 = 35 as 35 − 12 = x.',
        task: 'Which new story fits both equations?',
        hint: 'In the first equation, 12 is added to an unknown starting amount. In the second, taking it off gets you back to the start.',
        relationship: 'Start + increase = finish',
        quantities: [{ label: 'Start', value: 'x' }, { label: 'Increase', value: '12' }, { label: 'Finish', value: '35' }],
        choices: [{ text: 'You start with 12 bottles and give away x. There are 35 left.' },
          { text: 'A box has x beads. Add 12 beads and it has 35. How many were in the box at first?' },
          { text: 'Two groups bring 12 and 35 beads. How many beads are there altogether?' }],
        solution: 'The box story fits both forms. It starts with 23 beads; 23 + 12 = 35, and 35 − 12 = 23.',
      },
    ],
  },
]

export const mathsProblems = new Map(mathsMissions.flatMap(mission => mission.problems.map(problem => [problem.id, problem] as const)))
