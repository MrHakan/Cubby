/**
 * Who you meet on the road, and what they have to say about what comes next.
 * One friend per world, one line per level, and the last word goes to whoever
 * was under the ink.
 */
export const FRIENDS = [
  { kind: 'hare', name: 'Clover', voice: 9, lines: [
    'You\u2019re awake! It\u2019s so quiet. Can you find the notes?',
    'Some gaps are only for small people. I love those gaps.',
    'I threw my shell away once. Went much further than I meant to.',
    'Heavy isn\u2019t a bad thing to be. Ask that cracked floor.',
    'All the way up there? I\u2019ll watch. Watching is my sport.',
    'That\u2019s my uncle in there. He swallowed the song. Be kind, but be heavy.',
  ] },
  { kind: 'cat', name: 'Biscuit', voice: 5, lines: [
    'New up here? Springs like you better when you\u2019re small.',
    'One, two, three, swap. Even I can count that, and I\u2019m a cat.',
    'The lifts always come back. That\u2019s how I time my naps.',
    'The black ones hate weight. The blue ones hate nobody. Learn which is which.',
    'It\u2019s market day and nobody came. Make some noise for us.',
    'Auntie\u2019s not herself. When she stops to pant, that\u2019s your moment.',
  ] },
  { kind: 'tortoise', name: 'Barrow', voice: -4, lines: [
    'Wind never moved me. Then again, I never took my shell off.',
    'Paper bridges. I looked at one once. It tore.',
    'Go with the wind while it\u2019s going your way.',
    'Somebody left shells lying about. Borrow as many as you like.',
    'It\u2019s a long way down. I set off in spring. What is it now?',
    'My brother rolls when he\u2019s upset. He tires. We all do.',
  ] },
  { kind: 'owl', name: 'Juno', voice: 2, lines: [
    'Up, down. Opinions, really. You\u2019ll see.',
    'The plates want you at your full weight. Stand up straight.',
    'Thorns keep time too. Listen, then walk between.',
    'The machines forgot what they were for. Mind the black ones.',
    'I tried the ceiling once. Lovely view of the floor.',
    'She was the best of us at listening. She dives. Then she\u2019s stuck.',
  ] },
  { kind: 'dot', name: 'Dot', voice: 14, lines: [
    'Don\u2019t squash me! I used to be one of them. Then I heard you.',
    'The quiet is loudest in there. Keep counting.',
    'The wind and the floor both lie here. Trust your feet.',
    'Nearly a song. You can hear where the rest of it goes.',
    'It knows you\u2019re coming. When it moves, run.',
    'He was the first of us. Nobody ever sang to him.',
  ] },
  { kind: 'cub', name: 'Hum', voice: 0, lines: [
    'They asked me to play. I said I only know how to be quiet. They said start there.',
    'A drum gives back what you give it. More, if you\u2019re on time.',
    'You have to be small to go through a horn. Most big sounds start that way.',
    'I used to think strings were for tying things up.',
    'Everyone is here. Even the ones who don\u2019t like crowds.',
    'Last one. Don\u2019t count. You already know it.',
  ] },
];

/** What a boss says once it is itself again. */
export const FREED = {
  hare: 'Oh! It\u2019s morning.',
  cat: 'Whatever I broke, it was already broken.',
  tortoise: 'I was going so fast. It was horrible.',
  owl: 'You sang. I\u2019d forgotten which part was mine.',
  cub: 'It was so quiet. I thought nobody was coming.',
  stork: 'Thank you. You see further from down here.',
};
