export const coffeeUrl = 'https://www.buymeacoffee.com/sidedesert'
export const coffeeLink = <a href={coffeeUrl} target="_blank" rel="noreferrer">Buy me a coffee ↗</a>
const projects = <a href="https://sidedesert.github.io/blog/projects/" target="_blank" rel="noreferrer">Projects ↗</a>
const writing = <a href="https://sidedesert.github.io/blog/posts/" target="_blank" rel="noreferrer">Writing ↗</a>

const files = new Map([
  ['atlas.txt', `HOUSEHOLD ATLAS   /   western sheet

Port Clementine ── coast road ──┐
                                ├── petrol pump
Bellweather ────── hill road ───┘

Beyond the Western Array the page is blank.
Pencilled in the margin: “Try radio desert.”`],
  ['postcard.txt', `THE MERIDIAN HOTEL   /   Port Clementine
Grand opening · Dancing on the roof

Municipal archive, reverse
Building demolished in 1968.
Rooftop photograph taken in 1976.

Someone has written “radio velvet” over the stamp.`],
  ['shift.log', `Western Array · Evening handover
18:10   Put fresh water in the glass on the steps.
18:40   Picked up Bellweather between two presets.
18:42   Left the receiver settings in a hidden file.
        Use ls -a to find it.`],
  ['.receiver', 'The dial stops at six. Turn it one more click.\n> radio 7'],
])

const stations = new Map([
  ['desert', 'Ellis Vale · Desert Service\n“Whoever left the flowers, thank you. I found the glass on the steps. The water was still cold.”'],
  ['velvet', 'Vincent Bell · Velvet\n“Good evening from the roof of the Meridian Hotel. We’ve kept your usual table. Tomorrow we’re serving sole.”'],
  ['public', 'Arthur Finch · Public Broadcast\n“If you’ve misplaced the coast, please stay with your vehicle. The tide will be along shortly.”'],
])

const directory = <>{projects}    {writing}{'\n'}{[...files.keys()].filter(name => !name.startsWith('.')).join('    ')}</>
const programmes = [...stations.keys()].join('    ')
const responses = new Map<string, React.ReactNode>([
  ['ls', directory],
  ['ls -a', <>{directory}    .receiver</>],
  ['projects', projects],
  ['writing', writing],
  ['about', <>sideDesert is Siddarth Saha’s home for writing and software projects.{'\n'}<a href="https://github.com/sideDesert" target="_blank" rel="noreferrer">GitHub ↗</a></>],
  ['coffee', coffeeLink],
  ['whoami', 'guest@shiba'],
  ['pwd', '/western-array/sidedesert'],
  ['weather', 'Port Clementine · Clear through the second sunset.\nLast ferry passengers can collect lanterns at the sail loft.'],
  ['radio', 'Preset transcripts    ' + programmes + '\nTry radio desert.'],
  ['cat', 'Try cat atlas.txt. Use ls to list files.'],
  ['help', `about     projects    writing    coffee
whoami    pwd         weather    history

ls [-a]         List files, including hidden ones with -a
cat <file>      Read a file
radio [preset]  Read a broadcast transcript
night           Start the desert screensaver
clear           Clear the screen
home            Restore the profile card

Tab completes a command. ↑ ↓ recall previous lines.`],
])

const commands = [...responses.keys(), 'history', 'night', 'clear', 'home']

export function completions(line: string) {
  const prefix = line.trimStart().toLowerCase()
  if (prefix.startsWith('cat ')) {
    return [...files.keys()].filter(name => !name.startsWith('.') || prefix.startsWith('cat .'))
      .map(name => 'cat ' + name).filter(command => command.startsWith(prefix))
  }
  if (prefix.startsWith('radio ')) return [...stations.keys()].map(name => 'radio ' + name).filter(command => command.startsWith(prefix))
  return commands.filter(command => command.startsWith(prefix))
}

export function reply(command: string, history: string[]) {
  if (command === 'history') return history.map((entry, i) => (i + 1) + '  ' + entry).join('\n')
  if (command === 'radio 7') return '···  Bellweather, this is Seven. We can see the lights again.\n···  Sidedesert, please leave them on.\n···  Bellweather, this is Seven…'
  if (command === 'shiba') return 'Hibari factory guest book\n1986    One paw print. Crooked brass star.\n2026    Same paw print. Same star. One biscuit.'
  if (command.startsWith('cat ')) return files.get(command.slice(4)) ?? 'File not found. Try ls.'
  if (command.startsWith('radio ')) return stations.get(command.slice(6)) ?? 'Only static. Try radio for presets.'
  return responses.get(command) ?? 'Unknown command. Type help.'
}
