import {rmSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, test} from 'vitest'
import {
  buildCorpus,
  editRow,
  editedCorpus,
  lockedCorpus,
  runCorpus,
  runLocked,
  toText,
  withoutFields,
  withoutKey,
  words,
  type Prompt,
} from '../utils/corpus-fixtures.js'
import {assertCheckRow, fixturePath, named, runScript, type CheckRow} from '../utils/protocol-check.js'
import {
  VACUOUS,
  change,
  everySite,
  good,
  pinLine,
  runRebase,
  scoreRow,
  siteRow,
  variantLine,
} from '../utils/rebase-fixtures.js'
import {firstIndex, readEntries, rosterRow, runRoster, swap, withRobots, type Entry} from '../utils/roster-fixtures.js'

describe('the S-01 corpus check', () => {
  const PASSING_PREDICATES = ['C0', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6']

  const SENSITIVE_TEXTS = [
    'Make the price of each item larger today',
    'Hide the sign in button on the right',
    'Shrink the warning banner at the top now',
    'Move the checkout link to the left side',
    'Make the label show 5$ in bold please',
    'Make the recipient name on the card bigger',
    'Hide the alert at the top of the page',
    'Hide the alerts at the top of the page',
    'Make the amount due a bit bigger today',
    'Hide the amounts in the summary table now',
    'Shrink the one-time code box on the right',
    'Shrink the one time code box on the right',
    'Hide the one time pin box on the right side',
    'Hide the one time password field below please',
    'Hide the OTP box below the form please',
    'Make the credit-card logos a bit smaller',
    'Make the creditcard logos a bit smaller',
    'Make the credit card logos a bit smaller',
    'Hide the CVV hint below the form please',
    'Make the balance figure look a bit bigger',
    'Make the order total figure look a bit bigger',
    'Make the cost figure look a bit bigger',
    'Hide the billing address block on the page',
    'Make the invoice link look a bit bigger',
    'Hide the passcode hint below the form please',
    'Hide the api token hint below the form please',
  ]

  const SENSITIVE_PICKS: [string, Prompt][] = [
    ['pick.text', {text: 'Password'}],
    ['pick.css', {css: 'input[type=password]'}],
    ['pick.css', {css: 'button.signIn'}],
    ['pick.css', {css: '#sign_in_button'}],
    ['pick.css', {css: '.amount-due'}],
    ['pick.css', {css: '[data-test=creditCardNumber]'}],
    ['pick.role', {role: 'alert'}],
    ['pick.role', {role: 'alertdialog'}],
    ['pick.text', {role: 'button', text: 'Sign in'}],
    ['pick.text', {text: 'Balance'}],
    ['pick.text', {text: 'Total: $5'}],
  ]

  const ORDINARY_PICKS: Prompt[] = [
    {text: 'Top story'},
    {css: '.footprint > .hotpot'},
    {role: 'navigation', text: 'Sections'},
  ]

  const lockRows: CheckRow[] = [
    {
      name: 'a well-formed synthetic corpus passes every predicate, records the source mix and waits on the lock',
      run: () => runCorpus(buildCorpus()),
      code: 2,
      expects: [
        ...PASSING_PREDICATES.map((id) => ({line: `${id} `, match: /PASS/})),
        {line: 'C7 ', match: /product-lead=60/},
        {line: 'C8 ', match: /UNDECIDED: H-04/},
      ],
    },
    {
      name: 'a lock with another hash fails',
      run: () => runCorpus(buildCorpus(), ['--lock', fixturePath('lock-bogus.json')]),
      code: 1,
      expects: [{line: 'C8 ', match: /FAIL.*corpus sha256/}],
    },
    {
      name: 'no corpus file to read until the prompts exist is undecided',
      run: () => runScript('corpus-check'),
      code: 2,
      expects: [{match: /UNDECIDED: H-04/}],
    },
    {
      name: 'every stored file matching the lock passes outright',
      run: () => runLocked(lockedCorpus()),
      code: 0,
      expects: [{line: 'C8 ', match: /PASS.*matches/}],
    },
    {
      name: 'no captures directory stays undecided, because the hashes were not checked',
      run: () => {
        const setup = lockedCorpus()
        return runLocked(setup, setup.lock, [])
      },
      code: 2,
      expects: [{line: 'C8 ', match: /UNDECIDED: captures/}],
    },
    {
      name: 'a lock of arbitrary capture hashes fails',
      run: () => {
        const setup = lockedCorpus()
        const arbitrary = Object.fromEntries(Object.keys(setup.lock.captureSha256).map((key) => [key, '0'.repeat(64)]))
        return runLocked(setup, {...setup.lock, captureSha256: arbitrary})
      },
      code: 1,
      expects: [{line: 'C8 ', match: /FAIL.*capture\.json sha256/}],
    },
    {
      name: 'a capture swapped after the lock fails',
      run: () => {
        const setup = lockedCorpus()
        writeFileSync(join(setup.dir, 'bbc.com', 'capture.json'), '{"site":"swapped"}')
        return runLocked(setup)
      },
      expects: [{line: 'C8 ', match: /FAIL.*bbc\.com\/capture\.json sha256/}],
    },
    {
      name: 'a snapshot swapped after the lock fails',
      run: () => {
        const setup = lockedCorpus()
        writeFileSync(join(setup.dir, 'npr.org', 'snapshot.mhtml'), 'swapped')
        return runLocked(setup)
      },
      expects: [{line: 'C8 ', match: /FAIL.*npr\.org\/snapshot\.mhtml sha256/}],
    },
    {
      name: 'a per-prompt capture swapped after the lock fails',
      run: () => {
        const setup = lockedCorpus()
        writeFileSync(join(setup.dir, 'bbc.com', 'prompts', 'v1-t01.json'), 'swapped')
        return runLocked(setup)
      },
      expects: [{line: 'C8 ', match: /FAIL.*bbc\.com\/prompts\/v1-t01\.json sha256/}],
    },
    {
      name: 'a stored file that is missing fails',
      run: () => {
        const setup = lockedCorpus()
        rmSync(join(setup.dir, 'apnews.com', 'snapshot.mhtml'))
        return runLocked(setup)
      },
      expects: [{line: 'C8 ', match: /FAIL.*apnews\.com\/snapshot\.mhtml is missing/}],
    },
    {
      name: 'a lock without the snapshot and per-prompt hashes fails its format',
      run: () => {
        const setup = lockedCorpus()
        return runLocked(setup, withoutFields(setup.lock, ['snapshotSha256', 'promptCaptureSha256']))
      },
      expects: [{line: 'C8 ', match: /FAIL.*does not match its format.*snapshotSha256/}],
    },
    {
      name: 'a lock that leaves one Site out of the capture hashes fails',
      run: () => {
        const setup = lockedCorpus()
        return runLocked(setup, {...setup.lock, captureSha256: withoutKey(setup.lock.captureSha256, 'bbc.com')})
      },
      code: 1,
      expects: [{line: 'C8 ', match: /FAIL.*does not cover exactly the 12 Sites/}],
    },
    {
      name: 'a lock that leaves one Site out of the snapshot hashes fails',
      run: () => {
        const setup = lockedCorpus()
        return runLocked(setup, {...setup.lock, snapshotSha256: withoutKey(setup.lock.snapshotSha256, 'bbc.com')})
      },
      expects: [{line: 'C8 ', match: /FAIL.*snapshot hashes do not cover/}],
    },
    {
      name: 'a lock that leaves one picked prompt out of the per-prompt hashes fails',
      run: () => {
        const setup = lockedCorpus()
        const hashes = withoutKey(setup.lock.promptCaptureSha256, 'v1-t01')
        return runLocked(setup, {...setup.lock, promptCaptureSha256: hashes})
      },
      expects: [{line: 'C8 ', match: /FAIL.*per-prompt hashes/}],
    },
    {
      name: 'a lock that names a prompt without a pick fails',
      run: () => {
        const setup = lockedCorpus()
        const hashes = {...setup.lock.promptCaptureSha256, 'v1-t02': '3'.repeat(64)}
        return runLocked(setup, {...setup.lock, promptCaptureSha256: hashes})
      },
      expects: [{line: 'C8 ', match: /FAIL.*per-prompt hashes/}],
    },
    {
      name: 'a prompt id that is not a plain file name is refused before any file is read',
      run: () => runLocked(lockedCorpus(editedCorpus([['v1-t01', {promptId: '../evil'}]]))),
      expects: [{line: 'C8 ', match: /FAIL.*\.\.\/evil is not a file name/}],
    },
    {
      name: 'a corpus edited after the lock fails even with every capture intact',
      run: () => {
        const setup = lockedCorpus()
        const edited = editedCorpus([['v1-t02', {text: 'Hide the little box shown beside the main story'}]])
        writeFileSync(setup.lockPath, JSON.stringify(setup.lock))
        return runCorpus(edited, ['--lock', setup.lockPath, '--captures', setup.dir])
      },
      expects: [{line: 'C8 ', match: /FAIL.*corpus sha256/}],
    },
  ]

  const structureRows: CheckRow[] = [
    {
      name: 'a line that is not JSON fails C0',
      run: () => runScript('corpus-check', ['-'], `${toText(buildCorpus())}nope\n`),
      code: 1,
      expects: [{line: 'C0 ', match: /not JSON/}],
    },
    editRow('an unknown field fails C0', [['v1-t01', {note: 'x'}]], 'C0 ', /FAIL/),
    editRow('an empty pick fails C0', [['v1-t01', {pick: {}}]], 'C0 ', /FAIL/),
    editRow(
      'an expressibleWith outside the vocabulary fails C0',
      [['v1-t01', {expressibleWith: ['eval']}]],
      'C0 ',
      /FAIL/,
    ),
    {
      name: 'fifty-nine prompts fail C1',
      run: () => runCorpus(buildCorpus().slice(1)),
      expects: [{line: 'C1 ', match: /FAIL.*59 prompts/}],
    },
    editRow('a prompt id that does not match its turn fails C1', [['v1-t03', {promptId: 'v1-t99'}]], 'C1 ', /FAIL/),
    editRow('a pairing file that mixes categories fails C2', [], 'C2 ', /FAIL/, {
      args: ['--variants', fixturePath('variants-bad-pair.json')],
      code: 1,
    }),
    {
      name: 'a pairing that crosses categories fails C2 on that rule alone',
      run: () => runCorpus(buildCorpus(), ['--variants', fixturePath('variants-cross-pair.json')]),
      expects: [
        {line: 'C2 ', match: /FAIL.*v1 pairs two categories/},
        {line: 'C2 ', notMatch: /listed twice|each category|not an S-01/},
      ],
    },
    editRow('a second-block turn on the first Site fails C3', [['v1-t07', {siteKey: 'bbc.com'}]], 'C3 ', /FAIL/),
    editRow('a first-block turn on the second Site fails C3', [['v2-t05', {siteKey: 'apnews.com'}]], 'C3 ', /FAIL/),
    editRow('two picks in a block pass C6', [['v1-t05', {pick: undefined}]], 'C6 ', /PASS/),
    editRow('three picks in a block pass C6', [], 'C6 ', /PASS/),
    editRow(
      'a block with one pick fails C6',
      [
        ['v1-t03', {pick: undefined}],
        ['v1-t05', {pick: undefined}],
      ],
      'C6 ',
      /FAIL.*1 picks/,
    ),
    editRow('a block with four picks fails C6', [['v1-t02', {pick: {text: 'Sidebar'}}]], 'C6 ', /FAIL.*4 picks/),
  ]

  const kindRows: CheckRow[] = [
    editRow(
      'a block with no revise fails',
      [['v1-t04', {kind: 'restyle', revises: undefined, extends: 'v1-t02'}]],
      'C4 ',
      /FAIL/,
    ),
    editRow(
      'two revises in a block fail',
      [['v1-t05', {kind: 'revise', revises: 'v1-t01', extends: undefined}]],
      'C4 ',
      /FAIL.*2 revise/,
    ),
    editRow(
      'a revise at position 3 fails',
      [
        ['v1-t03', {kind: 'revise', revises: 'v1-t01'}],
        ['v1-t04', {kind: 'retext', revises: undefined, extends: 'v1-t02'}],
      ],
      'C4 ',
      /FAIL/,
    ),
    editRow('a revise pointing at a later turn fails', [['v1-t04', {revises: 'v1-t05'}]], 'C4 ', /FAIL/),
    editRow('a revise pointing at another block fails', [['v1-t04', {revises: 'v1-t06'}]], 'C4 ', /FAIL/),
    editRow('a missing extends at position 5 fails', [['v1-t05', {extends: undefined}]], 'C4 ', /FAIL/),
    editRow(
      'an extends that points at the revise fails',
      [['v1-t05', {extends: 'v1-t04'}]],
      'C4 ',
      /FAIL.*v1-t05 needs extends/,
    ),
    editRow(
      'an extends that points at itself fails',
      [['v1-t05', {extends: 'v1-t05'}]],
      'C4 ',
      /FAIL.*v1-t05 needs extends/,
    ),
    editRow(
      'a revise that points at itself fails',
      [['v1-t04', {revises: 'v1-t04'}]],
      'C4 ',
      /FAIL.*v1-t04 is a revise/,
    ),
    editRow('extends on an early turn fails', [['v1-t02', {extends: 'v1-t01'}]], 'C4 ', /FAIL/),
    editRow('a block without a declutter fails', [['v3-t02', {kind: 'restyle'}]], 'C4 ', /FAIL.*no declutter/),
    editRow(
      'a block without a restyle fails',
      [
        ['v3-t01', {kind: 'insert'}],
        ['v3-t05', {kind: 'insert'}],
      ],
      'C4 ',
      /FAIL.*no restyle/,
    ),
    editRow(
      'a block without a rearrange or retext fails',
      [['v3-t03', {kind: 'insert'}]],
      'C4 ',
      /FAIL.*no rearrange or retext/,
    ),
    editRow(
      'the revise may sit at position 5 with the extending prompt at 4',
      [
        ['v1-t04', {kind: 'restyle', revises: undefined, extends: 'v1-t02'}],
        ['v1-t05', {kind: 'revise', revises: 'v1-t01', extends: undefined}],
      ],
      'C4 ',
      /PASS/,
    ),
  ]

  const textRows: CheckRow[] = [
    editRow('four words fail', [['v1-t01', {text: 'Make it bigger please'}]], 'C5 ', /FAIL.*4 words/),
    editRow('five words pass', [['v1-t01', {text: 'Make the headline bigger please'}]], 'C5 ', /PASS/),
    editRow('sixty-one words fail', [['v1-t01', {text: words(61)}]], 'C5 ', /FAIL.*61 words/),
    editRow('sixty words pass', [['v1-t01', {text: words(60)}]], 'C5 ', /PASS/),
    editRow(
      'a repeated text fails after case and spacing are normalised',
      [['v1-t02', {text: '  SYNTHETIC validator  sentence number 1 for testing '}]],
      'C5 ',
      /FAIL.*repeats/,
    ),
    editRow('code characters fail', [['v1-t01', {text: 'Set the color: <b>red</b> for the title'}]], 'C5 ', /FAIL/),
    editRow('a URL fails', [['v1-t01', {text: 'Hide the box shown at https://example.test now'}]], 'C5 ', /FAIL/),
    editRow(
      'a semicolon counts as a code character',
      [['v1-t01', {text: 'Make the headline bigger; also change its colour'}]],
      'C5 ',
      /FAIL.*code characters/,
    ),
    ...SENSITIVE_TEXTS.map((text) =>
      editRow(`the sensitive text "${text}" fails`, [['v1-t01', {text}]], 'C5 ', /FAIL/),
    ),
    ...SENSITIVE_PICKS.map(([field, pick]) =>
      editRow(
        `the sensitive pick ${JSON.stringify(pick)} fails`,
        [['v1-t01', {pick}]],
        'C5 ',
        new RegExp(`FAIL.*v1-t01 ${field.replace('.', '\\.')} mentions`),
      ),
    ),
    ...ORDINARY_PICKS.map((pick) =>
      editRow(`the ordinary pick ${JSON.stringify(pick)} passes`, [['v1-t01', {pick}]], 'C5 ', /PASS/),
    ),
    editRow(
      'ordinary words that merely contain a sensitive stem pass',
      [['v1-t01', {text: 'Make the product cards a bit wider on this page'}]],
      'C5 ',
      /PASS/,
    ),
  ]

  test.for([
    ...named('C8 and the whole corpus', lockRows),
    ...named('C0 to C3 and C6', structureRows),
    ...named('C4', kindRows),
    ...named('C5', textRows),
  ])('$name', assertCheckRow)
})

describe('the S-01 rebase check for exit item d', () => {
  const siteRows: CheckRow[] = [
    scoreRow('six genuine passes pass', () => everySite('A'), [{line: pinLine('A'), match: /^A \(d\) PASS /}], {
      code: 0,
    }),
    scoreRow(
      'the vacuous case is undecided: a null overlay that already scores under 0.02',
      () => everySite('A').map((record) => ({...record, originalVsUnmodified: 0.01, emptyVsOriginal: 0.01})),
      [
        {line: variantLine('v1'), match: /UNDECIDED: vacuous/},
        {line: pinLine('A'), match: /UNDECIDED: vacuous/},
      ],
      {code: 2},
    ),
    scoreRow(
      'an empty regeneration on a vacuous site is never a pass',
      () => everySite('A').map((record) => ({...record, ...VACUOUS, regeneratedVsOriginal: 0})),
      [{notMatch: /PASS/}],
      {notCode: 0},
    ),
    siteRow(
      'the smaller null score decides: original versus unmodified at the limit is vacuous',
      {originalVsUnmodified: 0.02},
      /UNDECIDED: vacuous/,
    ),
    siteRow(
      'the smaller null score decides: empty versus original at the limit is vacuous',
      {emptyVsOriginal: 0.02},
      /UNDECIDED: vacuous/,
    ),
    siteRow(
      'a null overlay just above 0.02 is a real test and can pass',
      {originalVsUnmodified: 0.0201, emptyVsOriginal: 0.0201},
      /^A v1 PASS/,
    ),
    scoreRow(
      'one vacuous Variant of six leaves five passes, which is enough',
      () => change(everySite('A'), 'v1', 'bbc.com', VACUOUS),
      [
        {line: variantLine('v1'), match: /UNDECIDED: vacuous/},
        {line: pinLine('A'), match: /^A \(d\) PASS .*5 pass, 0 fail, 1 undecided of 6/},
      ],
      {code: 0},
    ),
    scoreRow(
      'two vacuous Variants leave the verdict undecided because four passes are not 75 percent',
      () => change(change(everySite('A'), 'v1', 'bbc.com', VACUOUS), 'v2', 'npr.org', VACUOUS),
      [{line: pinLine('A'), match: /UNDECIDED: vacuous/}],
      {code: 2},
    ),
    siteRow('a regeneration at exactly 0.02 passes', {regeneratedVsOriginal: 0.02}, /^A v1 PASS/),
    siteRow('a regeneration at 0.0201 fails', {regeneratedVsOriginal: 0.0201}, /^A v1 FAIL/),
    siteRow(
      'the larger of the two Site ratios decides the Variant',
      {regeneratedVsOriginal: 0.05},
      /^A v1 FAIL/,
      'v1',
      'theguardian.com',
    ),
    scoreRow(
      'a failing Site decides the Variant even when the other Site is vacuous',
      () =>
        change(
          change(everySite('A'), 'v1', 'theguardian.com', {regeneratedVsOriginal: 0.05}),
          'v1',
          'bbc.com',
          VACUOUS,
        ),
      [{line: variantLine('v1'), match: /^A v1 FAIL/}],
    ),
    scoreRow(
      'a failing Site decides the Variant even when the other Site is missing',
      () =>
        change(change(everySite('A'), 'v1', 'theguardian.com', {regeneratedVsOriginal: 0.05}), 'v1', 'bbc.com', {
          regeneratedVsOriginal: null,
        }),
      [{line: variantLine('v1'), match: /^A v1 FAIL/}],
    ),
    siteRow('a vacuous Site over 0.02 still fails', {...VACUOUS, regeneratedVsOriginal: 0.05}, /^A v1 FAIL/),
    siteRow(
      'a noisy Site over 0.02 stays undecided',
      {noiseFloor: 0.003, regeneratedVsOriginal: 0.05},
      /^A v1 UNDECIDED: noise/,
    ),
    siteRow('a missing Rebase record never passes the Variant', {regeneratedVsOriginal: null}, /UNDECIDED: missing/),
    siteRow('a Site whose noise floor is above 0.002 cannot be scored', {noiseFloor: 0.0021}, /UNDECIDED: noise/),
    siteRow('a Site whose noise floor is exactly 0.002 can be scored', {noiseFloor: 0.002}, /^A v1 PASS/),
  ]

  const pinRows: CheckRow[] = [
    scoreRow(
      'a pin that passes beside a pin that is undecided does not exit 0',
      () => [...everySite('A'), ...everySite('B').map((record) => ({...record, ...VACUOUS}))],
      [
        {line: pinLine('A'), match: /PASS/},
        {line: pinLine('B'), match: /UNDECIDED/},
      ],
      {code: 2},
    ),
    scoreRow(
      'two failing Variants fail the pin even if the rest is undecided',
      () =>
        change(change(everySite('A'), 'v1', 'bbc.com', {regeneratedVsOriginal: 0.5}), 'v2', 'npr.org', {
          regeneratedVsOriginal: 0.5,
        }),
      [{line: pinLine('A'), match: /^A \(d\) FAIL/}],
      {code: 1},
    ),
    scoreRow(
      'one failing Variant of six still leaves five possible passes',
      () => change(everySite('A'), 'v1', 'bbc.com', {regeneratedVsOriginal: 0.5}),
      [{line: pinLine('A'), match: /PASS .*5 pass, 1 fail/}],
      {code: 0},
    ),
    scoreRow(
      'one failing and one vacuous Variant leave the pin undecided, because five passes are still possible',
      () => change(change(everySite('A'), 'v1', 'bbc.com', {regeneratedVsOriginal: 0.5}), 'v2', 'npr.org', VACUOUS),
      [{line: pinLine('A'), match: /UNDECIDED: vacuous.*4 pass, 1 fail, 1 undecided/}],
      {code: 2},
    ),
    scoreRow(
      'a Variant that did not run holds the whole pin, whatever the others scored',
      () => everySite('A').filter((record) => record.variantId !== 'v4'),
      [{line: pinLine('A'), match: /UNDECIDED: variant held/}],
      {code: 2},
    ),
    scoreRow(
      'each pin is judged on its own',
      () => [...everySite('A'), ...everySite('B').map((record) => ({...record, regeneratedVsOriginal: 0.5}))],
      [
        {line: pinLine('A'), match: /PASS/},
        {line: pinLine('B'), match: /FAIL/},
      ],
      {code: 1},
    ),
    scoreRow(
      'a record for a Site outside the Variant fails',
      () => [...everySite('A'), good('A', 'v1', 'npr.org')],
      [{match: /FAIL.*A\/v1\/npr\.org/}],
      {code: 1},
    ),
    scoreRow(
      'a record listed twice fails',
      () => [...everySite('A'), good('A', 'v1', 'bbc.com')],
      [{match: /recorded twice/}],
      {code: 1},
    ),
    scoreRow(
      'a ratio outside 0 to 1 fails the format',
      () => change(everySite('A'), 'v1', 'bbc.com', {regeneratedVsOriginal: 2}),
      [],
      {
        code: 1,
      },
    ),
    {name: 'garbage is not a pass', run: () => runRebase('not json'), code: 1, expects: []},
    {
      name: 'a missing file is not a pass',
      run: () => runScript('rebase-check', [join(tempDir('rebase-'), 'nope.json')]),
      code: 2,
      expects: [{match: /UNDECIDED: rebase records/}],
    },
  ]

  test.for([...named('Site and Variant', siteRows), ...named('pin and file', pinRows)])('$name', assertCheckRow)
})

describe('the site roster check', () => {
  const robustly = (sites: Entry[]) => sites.map((entry) => withRobots(entry, true))

  const rosterRows: CheckRow[] = [
    {
      name: 'the shipped roster passes every predicate it can decide and leaves the robots check undecided',
      run: () => runRoster(readEntries()),
      code: 2,
      expects: [
        ...['Q1', 'Q2', 'Q3', 'Q5', 'Q6', 'X2', 'X3', 'X4'].map((id) => ({line: `${id} `, match: /PASS/})),
        {line: 'Q4 ', match: /UNDECIDED: H-19/},
        {line: 'Q7 ', match: /UNDECIDED/},
        {match: /needsLogin: trello\.com, todoist\.com/},
      ],
    },
    rosterRow(
      'the shipped roster passes outright once every site carries a robots verdict',
      robustly,
      [
        {line: 'Q4 ', match: /PASS/},
        {line: 'Q7 ', match: /PASS/},
      ],
      0,
    ),
    rosterRow(
      'one refusing site fails Q4',
      (sites) => swap(robustly(sites), 3, {robotsAllowsPath: false}),
      [{line: 'Q4 ', match: /FAIL/}],
      1,
    ),
    rosterRow(
      'one site left unchecked keeps Q4 undecided',
      (sites) => swap(robustly(sites), 5, {robotsAllowsPath: null, robotsCheckedAt: null}),
      [{line: 'Q4 ', match: /UNDECIDED: H-19 \(1 of 32/}],
      2,
    ),
    rosterRow(
      'a verdict without a check time is a structural failure',
      (sites) => swap(sites, 0, {robotsAllowsPath: true}),
      [{line: 'X4 ', match: /FAIL/}],
      1,
    ),
    rosterRow(
      'a thirteenth S-01 site fails Q1',
      (sites) => [...sites, {...sites[0], siteKey: 'bbc.co', url: 'https://www.bbc.co/news'}],
      [{line: 'Q1 ', match: /FAIL/}],
      1,
    ),
    rosterRow(
      'eleven S-01 sites fail Q1',
      (sites) => sites.filter((_, index) => index !== firstIndex(sites, 'S-01', {category: 'commerce'})),
      [{line: 'Q1 ', match: /FAIL/}],
    ),
    rosterRow(
      'twelve S-01 sites with a skewed category split fail Q1',
      (sites) => swap(sites, firstIndex(sites, 'S-01', {category: 'news'}), {category: 'saas'}),
      [{line: 'Q1 ', match: /FAIL/}],
    ),
    rosterRow(
      'a category outside news, saas and commerce cannot stand in for one',
      (sites) => swap(sites, firstIndex(sites, 'S-01', {category: 'commerce'}), {category: 'other'}),
      [{line: 'Q1 ', match: /FAIL/}],
    ),
    rosterRow(
      'a skewed static and spa split fails Q2',
      (sites) => swap(sites, firstIndex(sites, 'S-02', {kind: 'spa'}), {kind: 'static'}),
      [{line: 'Q2 ', match: /FAIL/}],
    ),
    rosterRow(
      'nineteen S-02 sites fail Q2 and Q3',
      (sites) => sites.filter((_, index) => index !== firstIndex(sites, 'S-02', {kind: 'spa'})),
      [
        {line: 'Q2 ', match: /FAIL/},
        {line: 'Q3 ', match: /FAIL/},
      ],
    ),
    rosterRow(
      'twenty-one S-03 sites fail Q3',
      (sites) => [...sites, {...sites[0], siteKey: 'bbc.co', url: 'https://www.bbc.co/news', usedBy: ['S-03']}],
      [{line: 'Q3 ', match: /FAIL/}],
    ),
    rosterRow(
      'a payment processor fails Q5',
      (sites) => swap(sites, 0, {siteKey: 'paypal.com', url: 'https://www.paypal.com/'}),
      [{line: 'Q5 ', match: /FAIL.*paypal\.com/}],
      1,
    ),
    rosterRow(
      'a bank by name fragment fails Q5',
      (sites) => swap(sites, 1, {siteKey: 'localbank.example', url: 'https://localbank.example/'}),
      [{line: 'Q5 ', match: /FAIL/}],
    ),
    rosterRow(
      'a government host fails Q5 through its label',
      (sites) => swap(sites, 2, {siteKey: 'service.gov.uk', url: 'https://www.service.gov.uk/'}),
      [{line: 'Q5 ', match: /FAIL/}],
    ),
    rosterRow(
      'a health site fails Q5',
      (sites) => swap(sites, 2, {siteKey: 'mayoclinic.org', url: 'https://www.mayoclinic.org/'}),
      [{line: 'Q5 ', match: /FAIL/}],
    ),
    rosterRow(
      'a health name fragment fails Q5 without any denylisted domain or label',
      (sites) => swap(sites, 2, {siteKey: 'myhealthnews.example', url: 'https://www.myhealthnews.example/'}),
      [{line: 'Q5 ', match: /FAIL.*myhealthnews\.example/}],
      1,
    ),
    rosterRow(
      'a login site used by S-02 fails Q6',
      (sites) => swap(sites, firstIndex(sites, 'S-02', {kind: 'spa'}), {needsLogin: true}),
      [{line: 'Q6 ', match: /FAIL/}],
      1,
    ),
    rosterRow(
      'the human ask list names every login site',
      (sites) => swap(sites, firstIndex(sites, 'S-01', {category: 'news'}), {needsLogin: true}),
      [{match: /needsLogin: bbc\.com, trello\.com, todoist\.com/}],
    ),
    rosterRow(
      'a repeated siteKey fails X2',
      (sites) => swap(sites, 1, {siteKey: 'bbc.com', url: 'https://www.bbc.com/sport'}),
      [{line: 'X2 ', match: /FAIL.*bbc\.com/}],
    ),
    rosterRow('a url outside its siteKey fails X3', (sites) => swap(sites, 0, {url: 'https://example.org/news'}), [
      {line: 'X3 ', match: /FAIL/},
    ]),
    rosterRow(
      'a hostname that only ends with the siteKey text fails X3',
      (sites) => swap(sites, 0, {url: 'https://evilbbc.com/news'}),
      [{line: 'X3 ', match: /FAIL.*bbc\.com/}],
    ),
    rosterRow('a subdomain of the siteKey passes X3', (sites) => swap(sites, 0, {url: 'https://news.bbc.com/'}), [
      {line: 'X3 ', match: /PASS/},
    ]),
    rosterRow('a plain http url fails X3', (sites) => swap(sites, 0, {url: 'http://www.bbc.com/news'}), [
      {line: 'X3 ', match: /FAIL/},
    ]),
    rosterRow(
      'an unknown field fails the schema',
      (sites) => swap(sites, 0, {note: 'extra'}),
      [{line: 'X1 ', match: /FAIL/}],
      1,
    ),
    {
      name: 'a roster that is not JSON fails',
      run: () => runScript('roster-check', ['-'], 'not json'),
      code: 1,
      expects: [],
    },
  ]

  test('reads the same roster from disk and from stdin', () => {
    expect(runScript('roster-check').out).toBe(runRoster(readEntries()).out)
  })

  test.for(rosterRows)('$name', assertCheckRow)
})
