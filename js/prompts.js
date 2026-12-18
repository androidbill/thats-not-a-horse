// Original phrases written for this game. Add your own: one per line.
const lines = (s) => s.trim().split('\n').map((l) => l.trim()).filter(Boolean);

export const PACKS = {
  family: {
    label: 'Family',
    phrases: lines(`
      A penguin late for work
      Grandad winning a dance battle
      A snail on a rollercoaster
      Teaching a goldfish to drive
      The world's worst haircut
      A ghost who is scared of people
      Breakfast in a volcano
      A giraffe stuck in a lift
      Socks that don't get along
      An octopus doing the washing up
      A very small giant
      Sneezing into a birthday cake
      A cow jumping on a trampoline
      The queen of the pigeons
      Losing a race to a tortoise
      A robot having a bath
      A shark at the dentist
      Homework eaten by a dragon
      A banana wearing a disguise
      Camping in the living room
      A wizard with hiccups
      Two sheep sharing an umbrella
      A crocodile with sore teeth
      Falling asleep in soup
      A cat running for president
      Dad trapped in a deckchair
      A dinosaur blowing out candles
      An elephant hiding behind a lamp post
      The teacher is secretly three ducks
      A snowman on holiday
      Pizza delivery to the moon
      A hedgehog in a balloon shop
      Fighting over the last potato
      A bear who forgot to hibernate
      Walking a very large spider
      The tooth fairy's day off
      A horse in high heels
      Stuck in a revolving door
      A pirate who gets seasick
      The fastest grandma in the world
      A vampire at the beach
      Bees having a meeting
      A mermaid learning to ride a bike
      Upside down dinner party
      A sausage dog that goes round the corner
      An alien ordering chips
      Juggling angry hamsters
      A knight who can't get off the toilet
      The moon needs a nap
      A frog with a briefcase
      Getting chased by a cheese
      A chicken crossing a tightrope
      Monkey stealing a sandwich
      The longest sneeze ever
      A whale in a paddling pool
      A scarecrow making friends with crows
      Ironing a pancake
      A squirrel robbing a bank
      Giving a tiger a bath
      A cloud that follows you home
      Mum finds the missing sock kingdom
      A worm wearing a scarf
      Skydiving with a piano
      A yeti selling ice cream
      Spaghetti for hair
      A lion afraid of a mouse
      Brushing a monster's teeth
      An egg on a first day at school
      Football match against ants
      A parrot that tells secrets
      Trying to hug a cactus
      A unicorn in a traffic jam
      The bus driver is a baby
      A potato winning a medal
      Building a sandcastle in a storm
      A mouse driving a monster truck
      Wearing trousers as a hat
      A camel in the swimming pool
      The dog is doing the shopping
      An astronaut who dropped his sandwich
      A kangaroo posting letters
      A trumpet full of custard
      Sharing a tent with a moose
      A superhero stuck in a tree
      Jelly on a trampoline
      A crab giving a haircut
      The slowest burglar in town
      A sloth running a marathon
      Accidentally marrying a tree
      A panda playing the drums
      The sun wearing sunscreen
      A duck with a motorbike
      Hide and seek with a lighthouse
      An orchestra of frogs
      Christmas in a submarine
      A flamingo doing yoga
      Opening a door to a room full of balloons
      A baby lifting weights
      Grandma's secret rocket
      A fox reading a bedtime story`),
  },
  adult: {
    label: 'Adults (18+)',
    phrases: lines(`
      Texting your ex at 3am
      The world's worst stripper
      Hungover at a christening
      Getting caught by your mother-in-law
      A very awkward threesome
      Your boss on a sex swing
      Naked gardening accident
      The walk of shame
      Drunk uncle at the wedding
      Farting during yoga
      Skinny dipping with jellyfish
      Sending a nude to the family group chat
      First date at the clinic
      Wine for breakfast
      Being sick in a taxi
      A nudist in a snowstorm
      Pretending to enjoy a massage
      Grandma finds the handcuffs
      The neighbours can hear everything
      Crying in a kebab shop
      A regrettable tattoo
      Stuck in skinny jeans
      Office party photocopier incident
      Tinder date brings their mum
      Going commando on a windy day
      A hen night gone wrong
      Waxing disaster
      Sleeping with the boss
      Beer goggles
      Locked out in your pants
      Romantic night ruined by the dog
      Accidentally liking an old holiday photo
      A vicar at a strip club
      Midlife crisis on a motorbike
      Vomiting on a first kiss
      Couples therapy with a puppet
      Losing your swimming trunks
      The morning after the night before
      A fight over the hotel minibar
      Faking a phone call to escape a date
      Drinking alone with a cat
      An orgy but everyone is tired
      Dad's secret leather outfit
      Fake tan catastrophe
      Doing it in a tent
      Toilet with no lock
      A bra used as a slingshot
      The stag do ended up in Norway
      Speed dating in a sauna
      Bad karaoke breakup song
      Peeing behind a very small bush
      An underwhelming strip poker game
      Having a wee in the sea
      Flirting your way out of a parking ticket
      Hiding in the wardrobe
      Someone walked in on us
      Too drunk to find the bed
      A hot tub full of regret
      Calling your teacher sexy
      Splitting your trousers at a funeral
      Viagra in the punch
      A love letter sent to HR
      Nipple caught in a zip
      Kissing the wrong twin
      Snoring during sex
      The bouncer is your dad
      Tequila was a mistake
      An open marriage and a closed door
      Sexy nurse costume at a real hospital
      Moustache ride`),
  },
};

export function pickPhrases(pack, count, avoid = new Set(), rand = Math.random) {
  const all = (PACKS[pack] ?? PACKS.family).phrases;
  const fresh = all.filter((p) => !avoid.has(p));
  const pool = fresh.length >= count ? [...fresh] : [...all];
  const out = [];
  while (out.length < count) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}
