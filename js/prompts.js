// Original phrases written for this game. Add your own: one per line.
const lines = (s) => s.trim().split('\n').map((l) => l.trim()).filter(Boolean);

export const PACKS = {
  family: {
    label: 'Everyday silly', group: 'Family',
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
    label: 'Adults (18+)', group: 'Adults',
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

const more = (label, text) => ({ label, group: 'Family', phrases: lines(text) });
Object.assign(PACKS, {
  animals: more('Animals', `
    A hippo doing ballet
    A chameleon at a disco
    Penguins queuing for a bus
    A very proud snail
    A giraffe wearing a scarf
    Bats having a sleepover
    A llama on a skateboard
    An owl who cannot stay awake
    A dog chasing its own shadow
    A lobster in a hot tub
    Sheep counting humans
    A sloth late for a meeting
    A peacock with stage fright
    A seal balancing a pizza
    Two goats arguing on a bridge
    A hedgehog hugging a balloon
    A cat pretending not to care
    A woodpecker with a headache
    A walrus in a rowing boat
    A parrot learning a rude word
    A tortoise winning the lottery
    A kangaroo stuck in a revolving door
    A fox pretending to be a chicken
    A bear stealing a picnic
    A cow looking at the moon`),
  food: more('Food', `
    A sandwich running for mayor
    Spaghetti escaping a pan
    A pancake flipping out
    Broccoli at a birthday party
    A cupcake with a tiny parachute
    The world's biggest chip
    A pizza with a bad attitude
    Sausages sunbathing
    A banana slipping on a person
    A very tired avocado
    Ice cream melting on a hot day
    A tomato who cannot decide
    Cheese on the moon
    An egg learning to juggle
    A baguette wearing a beret
    Soup with a surprise inside
    A burger on a rollercoaster
    A pie that fights back
    Pickles in a tiny hot tub
    A cookie with trust issues
    A watermelon rolling downhill
    A lemon making a sour face
    A very cold milkshake
    Noodles tangled in a bicycle
    A sushi roll on a conveyor belt`),
  holidays: more('Holidays', `
    Santa stuck in a chimney
    A pumpkin with second thoughts
    Fireworks over a cat
    An Easter bunny on a day off
    A turkey in disguise
    A snowman melting politely
    A birthday cake on fire
    Trick or treating with a ghost
    A giant gift with a surprise inside
    Reindeer lost in a car park
    A Christmas tree wearing sunglasses
    Counting down at midnight
    A beach holiday in a snowstorm
    Dad assembling the tinsel
    A very small Easter egg hunt
    A wedding cake falling over
    Pulling a cracker with a crocodile
    A haunted birthday party
    Valentine's card for a robot
    A pirate Christmas
    Elves on strike
    A ghost trying a costume
    Grandma winning at charades
    A sparkler writing a name
    The longest queue for presents`),
  fantasy: more('Fantasy', `
    A dragon with a cold
    A wizard's pet goldfish
    A castle on a cloud
    A troll who hates bridges
    A knight afraid of the dark
    An elf with a very big hat
    A mermaid's day at the office
    A unicorn stuck in traffic
    A giant lost in a shopping centre
    A fairy losing her wand
    A witch who is allergic to cats
    A very polite ogre
    A map to the world's worst treasure
    A talking sword with opinions
    A tiny dragon on a birthday cake
    A haunted teapot
    A phoenix waiting for the oven
    A broomstick parking ticket
    A magic carpet needing a wash
    The last dragon in a library
    A goblin selling umbrellas
    A castle with a very long staircase
    Fairies fighting over a mushroom
    A prince who cannot swim
    A wizard learning to text`),
  movies: more('Movie Scenes', `
    A heist movie starring pigeons
    A spy hiding in a bowl of soup
    A cowboy afraid of horses
    A space chase with a shopping trolley
    A monster who just wants to dance
    A detective following a banana
    A sad robot at a wedding
    A pirate film set in a bathtub
    The hero loses their trousers
    A very slow car chase
    A shark who is also a lawyer
    A romantic dinner for two ghosts
    An action hero at the dentist
    A superhero with a bad back
    Cowboys at the swimming baths
    A film about a very lazy volcano
    A zombie learning to jog
    A talent show for aliens
    The villain ordering a coffee
    A kung fu grandma
    A musical set in a laundrette
    A spaceship made of cheese
    A time traveller late for lunch
    A dinosaur at the cinema
    A mermaid in a courtroom`),
  office: more('Office Life', `
    A meeting that could have been a biscuit
    The photocopier has feelings
    A boss riding a tricycle
    Desk lunch disaster
    Someone reply-all to everyone
    A cat joining the video call
    The slowest lift in the world
    A stapler with a secret
    Running late with a huge coffee
    An office plant that sees everything
    The Christmas party karaoke
    A very long email
    A spreadsheet on fire
    A fire drill in socks
    The boss learns to use emoji
    Printing a thousand copies by mistake
    Sitting on a chair that keeps sinking
    A parrot in the open-plan office
    Dad's first video meeting
    Nobody can find the meeting room`),
});

// The "mix" pack draws on every Family pack at once.
PACKS.mix = { label: 'Mix of all Family packs', group: 'Family', get phrases() { return Object.values(PACKS).filter((p) => p.group === 'Family' && p !== PACKS.mix).flatMap((p) => p.phrases); } };

// Phrases the host typed in. Up to 20 lines, each cut to 60 characters.
export const cleanCustom = (text) => String(text ?? '').split('\n').map((l) => l.trim().replace(/\s+/g, ' ').slice(0, 60)).filter(Boolean).slice(0, 20);

// Pick `count` phrases. One of the host's own phrases is always offered when there are any.
export function pickPhrases(pack, count, avoid = new Set(), rand = Math.random, custom = []) {
  const own = cleanCustom(Array.isArray(custom) ? custom.join('\n') : custom);
  const all = (PACKS[pack] ?? PACKS.family).phrases;
  const fresh = all.filter((p) => !avoid.has(p));
  const pool = fresh.length >= count ? [...fresh] : [...all];
  const out = [];
  const mine = own.filter((p) => !avoid.has(p));
  if (mine.length && count > 0) out.push(mine[Math.floor(rand() * mine.length)]);
  while (out.length < count) {
    const next = pool.splice(Math.floor(rand() * pool.length), 1)[0];
    if (!out.includes(next)) out.push(next);
  }
  return out;
}
