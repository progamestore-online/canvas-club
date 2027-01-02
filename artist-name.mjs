// Made-up artist names. Other people only ever see one of these on a shared
// drawing, never the name from the artist's sign-in. A name is picked at random,
// so nothing about the account can be worked out from it.
const FIRST = [
  'Bold', 'Brave', 'Breezy', 'Bright', 'Calm', 'Cheery', 'Clever', 'Curious', 'Daring', 'Dreamy',
  'Friendly', 'Gentle', 'Glowing', 'Golden', 'Happy', 'Jolly', 'Kind', 'Lively', 'Lucky', 'Merry',
  'Mighty', 'Misty', 'Nimble', 'Noble', 'Patient', 'Playful', 'Proud', 'Quick', 'Quiet', 'Rapid',
  'Royal', 'Shiny', 'Silver', 'Smiling', 'Snowy', 'Sparkly', 'Speedy', 'Starry', 'Steady', 'Sunny',
  'Swift', 'Wise', 'Witty', 'Zippy',
];
const SECOND = [
  'Alpaca', 'Badger', 'Bison', 'Camel', 'Deer', 'Dolphin', 'Eagle', 'Falcon', 'Finch', 'Fox',
  'Gecko', 'Giraffe', 'Hamster', 'Hedgehog', 'Heron', 'Horse', 'Kangaroo', 'Kingfisher', 'Kitten', 'Koala',
  'Lion', 'Llama', 'Lynx', 'Meerkat', 'Moose', 'Otter', 'Owl', 'Panda', 'Parrot', 'Penguin',
  'Pony', 'Puffin', 'Puppy', 'Quokka', 'Rabbit', 'Seal', 'Sparrow', 'Squirrel', 'Starling', 'Swan',
  'Tiger', 'Toucan', 'Turtle', 'Wombat', 'Zebra',
];

/** Shown when a drawing has no made-up name, such as one saved before they existed. */
export const UNNAMED = 'PGS artist';

const pick = (words) => words[crypto.getRandomValues(new Uint32Array(1))[0] % words.length];
export const makeArtistName = () => pick(FIRST) + ' ' + pick(SECOND);

/** Where one artist's made-up name is kept. It can never be a drawing id. */
export const artistRecord = (owner) => 'artist:' + owner;
