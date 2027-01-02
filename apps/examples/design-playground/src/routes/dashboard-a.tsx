import {createFileRoute} from '@tanstack/react-router'

export const Route = createFileRoute('/dashboard-a')({
  head: () => ({
    links: [
      {
        rel: 'stylesheet',
        href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap',
      },
    ],
  }),
  component: DashboardA,
})

type Art = {src: string; w: number; h: number}

const art = (name: string, w: number, h: number): Art => ({src: `/dashboard-a/${name}.svg`, w, h})

const GRID_LINES = [
  {node: '28:1486', y: 0, art: art('grid-dashed', 658, 1)},
  {node: '28:1485', y: 50, art: art('grid-dashed', 658, 1)},
  {node: '28:1487', y: 100, art: art('grid-dashed', 658, 1)},
  {node: '28:1488', y: 149.99995, art: art('grid-solid', 658, 1)},
]

type ChartGroup = {
  node: string
  x: number
  y: number
  w: number
  h: number
  label: {node: string; text: string; x: number; y: number; w: number}
  bars: {node: string; x: number; y: number; h: number; tone: 'o' | 'd'}[]
}

const CHART_GROUPS: ChartGroup[] = [
  {
    node: '28:1489',
    x: 20,
    y: 60,
    w: 22,
    h: 111,
    label: {node: '28:1490', text: '01', x: 5, y: 100, w: 12},
    bars: [
      {node: '28:1491', x: 0, y: 24, h: 66, tone: 'o'},
      {node: '28:1492', x: 14, y: 0, h: 90, tone: 'd'},
    ],
  },
  {
    node: '28:1493',
    x: 70,
    y: 40,
    w: 22,
    h: 131,
    label: {node: '28:1494', text: '02', x: 4, y: 120, w: 14},
    bars: [
      {node: '28:1495', x: 0, y: 0, h: 110, tone: 'o'},
      {node: '28:1496', x: 14, y: 86, h: 24, tone: 'd'},
    ],
  },
  {
    node: '28:1497',
    x: 120,
    y: 84,
    w: 22,
    h: 87,
    label: {node: '28:1498', text: '03', x: 4, y: 76, w: 14},
    bars: [
      {node: '28:1499', x: 0, y: 0, h: 66, tone: 'o'},
      {node: '28:1500', x: 14, y: 20, h: 46, tone: 'd'},
    ],
  },
  {
    node: '28:1501',
    x: 170,
    y: 57,
    w: 22,
    h: 114,
    label: {node: '28:1502', text: '04', x: 4, y: 103, w: 14},
    bars: [
      {node: '28:1503', x: 0, y: 65, h: 28, tone: 'o'},
      {node: '28:1504', x: 14, y: 0, h: 93, tone: 'd'},
    ],
  },
  {
    node: '28:1505',
    x: 220,
    y: 17,
    w: 22,
    h: 154,
    label: {node: '28:1506', text: '05', x: 4, y: 143, w: 14},
    bars: [
      {node: '28:1507', x: 0, y: 0, h: 133, tone: 'o'},
      {node: '28:1508', x: 14, y: 67, h: 66, tone: 'd'},
    ],
  },
  {
    node: '28:1509',
    x: 270,
    y: 84,
    w: 22,
    h: 87,
    label: {node: '28:1510', text: '06', x: 4, y: 76, w: 14},
    bars: [
      {node: '28:1511', x: 0, y: 0, h: 66, tone: 'o'},
      {node: '28:1512', x: 14, y: 38, h: 28, tone: 'd'},
    ],
  },
  {
    node: '28:1513',
    x: 320,
    y: 77,
    w: 22,
    h: 94,
    label: {node: '28:1514', text: '07', x: 5, y: 83, w: 13},
    bars: [
      {node: '28:1515', x: 0, y: 20, h: 53, tone: 'o'},
      {node: '28:1516', x: 14, y: 0, h: 73, tone: 'd'},
    ],
  },
  {
    node: '28:1517',
    x: 370,
    y: 100,
    w: 22,
    h: 71,
    label: {node: '28:1518', text: '08', x: 4, y: 60, w: 14},
    bars: [
      {node: '28:1519', x: 0, y: 16, h: 34, tone: 'o'},
      {node: '28:1520', x: 14, y: 0, h: 50, tone: 'd'},
    ],
  },
  {
    node: '28:1521',
    x: 420,
    y: 38,
    w: 22,
    h: 133,
    label: {node: '28:1522', text: '09', x: 4, y: 122, w: 14},
    bars: [
      {node: '28:1523', x: 0, y: 0, h: 112, tone: 'o'},
      {node: '28:1524', x: 14, y: 46, h: 66, tone: 'd'},
    ],
  },
  {
    node: '28:1525',
    x: 470,
    y: 94,
    w: 22,
    h: 77,
    label: {node: '28:1526', text: '10', x: 5, y: 66, w: 12},
    bars: [
      {node: '28:1527', x: 0, y: 0, h: 56, tone: 'o'},
      {node: '28:1528', x: 14, y: 22, h: 34, tone: 'd'},
    ],
  },
  {
    node: '28:1529',
    x: 520,
    y: 78,
    w: 22,
    h: 93,
    label: {node: '28:1530', text: '11', x: 6, y: 82, w: 11},
    bars: [
      {node: '28:1531', x: 0, y: 0, h: 72, tone: 'o'},
      {node: '28:1532', x: 14, y: 9, h: 63, tone: 'd'},
    ],
  },
  {
    node: '28:1533',
    x: 570,
    y: 44,
    w: 22,
    h: 127,
    label: {node: '28:1534', text: '12', x: 5, y: 116, w: 12},
    bars: [
      {node: '28:1535', x: 0, y: 0, h: 106, tone: 'o'},
      {node: '28:1536', x: 14, y: 78, h: 28, tone: 'd'},
    ],
  },
  {
    node: '28:1537',
    x: 620,
    y: 87,
    w: 22,
    h: 84,
    label: {node: '28:1538', text: '13', x: 5, y: 73, w: 13},
    bars: [
      {node: '28:1539', x: 0, y: 0, h: 63, tone: 'o'},
      {node: '28:1540', x: 14, y: 13, h: 50, tone: 'd'},
    ],
  },
]

type SidebarItem = {
  btn: string
  icon: string
  frame: string
  glyph: string
  text: string
  label: string
  art: Art
  box: {x: number; y: number}
}

const MENU_ITEMS: SidebarItem[] = [
  {
    btn: '10:983',
    icon: '10:168',
    frame: '1:51',
    glyph: '1:52',
    text: '10:169',
    label: 'Dashboard',
    art: art('icon-chart', 15, 15),
    box: {x: 1.5002, y: 1.5003},
  },
  {
    btn: '10:984',
    icon: '6:4812',
    frame: '1:43',
    glyph: '1:44',
    text: '6:4813',
    label: 'Salary',
    art: art('icon-buy', 15, 15),
    box: {x: 1.5, y: 1.5},
  },
  {
    btn: '10:985',
    icon: '6:4815',
    frame: '1:35',
    glyph: '1:36',
    text: '6:4816',
    label: 'Employee',
    art: art('icon-document', 13.5, 15),
    box: {x: 2.25, y: 1.5},
  },
  {
    btn: '10:986',
    icon: '6:4818',
    frame: '1:27',
    glyph: '1:28',
    text: '6:4819',
    label: 'Reimbursement',
    art: art('icon-chat', 15, 15),
    box: {x: 1.5, y: 1.5},
  },
]

const OTHER_ITEMS: SidebarItem[] = [
  {
    btn: '10:990',
    icon: '6:4821',
    frame: '1:22',
    glyph: '1:23',
    text: '6:4822',
    label: 'Settings',
    art: art('icon-setting', 14.25, 15),
    box: {x: 1.8749, y: 1.5001},
  },
  {
    btn: '10:991',
    icon: '6:4824',
    frame: '1:14',
    glyph: '1:15',
    text: '6:4825',
    label: 'Payment',
    art: art('icon-wallet', 15, 13.5),
    box: {x: 1.5, y: 2.25},
  },
  {
    btn: '10:992',
    icon: '6:4827',
    frame: '1:9',
    glyph: '1:10',
    text: '6:4828',
    label: 'Accounts',
    art: art('icon-profile', 12, 15),
    box: {x: 3, y: 1.5},
  },
  {
    btn: '10:993',
    icon: '6:4830',
    frame: '1:3',
    glyph: '1:4',
    text: '6:4831',
    label: 'Help',
    art: art('icon-info', 15, 15),
    box: {x: 1.4999, y: 1.4994},
  },
]

const ACTIVE_ITEM = '10:983'

const SCHEDULE_ROWS = [
  {
    node: '41:2014',
    initials: 'MS',
    tone: '#fd6f41',
    title: 'Monthly Salary',
    when: 'Jul, 25',
    amount: '$90,156',
    xx: '6:4800',
  },
  {
    node: '41:2015',
    initials: 'AR',
    tone: '#ada1a1',
    title: 'Approved Reimbursement',
    when: 'Jul, 28',
    amount: '$12,485',
    xx: '6:4802',
  },
  {
    node: '41:2016',
    initials: 'PB',
    tone: '#2f292b',
    title: 'Performance Bonus',
    when: 'Aug, 01',
    amount: '$23,562',
    xx: '6:4804',
  },
  {
    node: '120:1824',
    initials: 'AR',
    tone: '#fd6f41',
    title: 'Approved Reimbursement',
    when: 'Jul, 28',
    amount: '$12,485',
    xx: '6:4800',
  },
]

const CATEGORY_ROWS = [
  {
    node: '41:861',
    row: '41:862',
    label: 'Salary',
    labelNode: '41:863',
    amount: '$90,156',
    amountNode: '41:864',
    bar: '41:865',
    fill: 200,
  },
  {
    node: '41:868',
    row: '41:869',
    label: 'Marketing Budget',
    labelNode: '41:870',
    amount: '$90,156',
    amountNode: '41:871',
    bar: '41:872',
    fill: 80,
  },
  {
    node: '41:875',
    row: '41:876',
    label: 'Reimbursement',
    labelNode: '41:877',
    amount: '$90,156',
    amountNode: '41:878',
    bar: '41:879',
    fill: 30,
  },
]

function Drawn({
  node,
  art: a,
  className,
  style,
}: {
  node?: string
  art: Art
  className?: string
  style?: React.CSSProperties
}) {
  return (
    <img
      data-conciv-fom={node}
      src={a.src}
      alt=""
      width={a.w}
      height={a.h}
      style={style}
      className={`max-w-none shrink-0 ${className ?? ''}`}
    />
  )
}

function SidebarButton({item}: {item: SidebarItem}) {
  const active = item.btn === ACTIVE_ITEM
  return (
    <div
      data-conciv-fom={`I23:1522;${item.btn}`}
      className={`flex w-full items-center gap-[14px] rounded-[20px] px-5 py-2.5 ${active ? 'bg-white' : 'opacity-60'}`}
    >
      <div data-conciv-fom={`I23:1522;${item.btn};${item.icon}`} className="relative size-[18px] shrink-0">
        <div
          data-conciv-fom={`I23:1522;${item.btn};${item.icon};${item.frame}`}
          className="absolute"
          style={{left: item.box.x, top: item.box.y, width: item.art.w, height: item.art.h}}
        >
          <Drawn node={`I23:1522;${item.btn};${item.icon};${item.frame};${item.glyph}`} art={item.art} />
        </div>
      </div>
      <span
        data-conciv-fom={`I23:1522;${item.btn};${item.text}`}
        className="text-sm leading-[22px] whitespace-nowrap text-[#232323]"
      >
        {item.label}
      </span>
    </div>
  )
}

function NavGroup({
  node,
  headingNode,
  headingTextNode,
  heading,
  items,
  alignEnd,
}: {
  node: string
  headingNode: string
  headingTextNode: string
  heading: string
  items: SidebarItem[]
  alignEnd: boolean
}) {
  return (
    <div
      data-conciv-fom={`I23:1522;${node}`}
      className={`flex w-full flex-col gap-1 ${alignEnd ? 'items-end' : 'items-start justify-center'}`}
    >
      <div data-conciv-fom={`I23:1522;${headingNode}`} className="flex w-full items-center gap-2 px-5 py-2">
        <span
          data-conciv-fom={`I23:1522;${headingTextNode}`}
          className="text-[11px] leading-[11px] font-semibold tracking-[1px] whitespace-nowrap text-[#232323] uppercase opacity-30"
        >
          {heading}
        </span>
      </div>
      {items.map((item) => (
        <SidebarButton key={item.btn} item={item} />
      ))}
    </div>
  )
}

function Sidebar() {
  return (
    <aside data-conciv-fom="23:1522" className="flex h-[1040px] w-60 shrink-0 flex-col items-start bg-[#ecf1f4]">
      <div data-conciv-fom="I23:1522;10:1061" className="flex w-full items-center justify-center gap-[11px] px-5 py-8">
        <div data-conciv-fom="I23:1522;10:1061;6:4755" className="relative size-[53px] shrink-0 overflow-clip">
          <Drawn node="I23:1522;10:1061;6:4756" art={art('ring-53', 53, 53)} className="absolute top-0 left-0" />
          <div className="absolute top-[5px] left-[5px] size-[43px] overflow-clip rounded-full">
            <img
              data-conciv-fom="I23:1522;10:1061;6:4758"
              src="/dashboard-a/photo-female.png"
              alt=""
              className="absolute top-[-53px] left-[-41px] h-[178.909px] w-[120px] max-w-none object-cover"
            />
          </div>
        </div>
        <div data-conciv-fom="I23:1522;10:1061;6:4759" className="flex w-28 shrink-0 flex-col items-start">
          <span
            data-conciv-fom="I23:1522;10:1061;6:4760"
            className="w-full text-sm leading-[22px] font-medium text-[#121212]"
          >
            Andi Johnson
          </span>
          <span
            data-conciv-fom="I23:1522;10:1061;6:4761"
            className="w-full text-[13px] leading-[21px] whitespace-nowrap text-[#737b8b]"
          >
            Financial Manager
          </span>
        </div>
      </div>
      <nav data-conciv-fom="I23:1522;10:979" className="flex w-full flex-col items-start gap-10 px-5">
        <NavGroup
          node="10:980"
          headingNode="10:981"
          headingTextNode="10:982"
          heading="MENU"
          items={MENU_ITEMS}
          alignEnd={false}
        />
        <NavGroup
          node="10:987"
          headingNode="10:988"
          headingTextNode="10:989"
          heading="Others"
          items={OTHER_ITEMS}
          alignEnd
        />
      </nav>
    </aside>
  )
}

function Header() {
  return (
    <div data-conciv-fom="23:1481" className="flex w-full items-center justify-between pt-8 pr-[60px] pb-10 pl-10">
      <div data-conciv-fom="23:1482" className="flex items-center gap-[58px]">
        <h1
          data-conciv-fom="23:1483"
          className="text-[50px] leading-[60px] tracking-[-2px] whitespace-nowrap text-[#121212]"
        >
          Dashboard
        </h1>
        <div
          data-conciv-fom="23:1484"
          className="flex h-11 w-[422px] shrink-0 items-center gap-2 rounded-[22px] bg-[#e0e9ef] px-5 py-3"
        >
          <span
            data-conciv-fom="I23:1484;6:4806"
            className="w-[362px] shrink-0 text-[13px] leading-[18px] text-[#737b8b]"
          >
            Enter your search
          </span>
          <Drawn node="I23:1484;6:4807" art={art('icon-search', 20, 20)} />
        </div>
      </div>
      <div data-conciv-fom="23:1485" className="relative h-[26px] w-6 shrink-0">
        <Drawn node="23:1486" art={art('icon-notification', 24, 24)} className="absolute top-0.5 left-0" />
        <div className="absolute top-0 left-[14px] flex size-2 items-center justify-center">
          <Drawn node="23:1487" art={art('dot-badge', 10, 10)} />
        </div>
      </div>
    </div>
  )
}

function ChartCard() {
  return (
    <div
      data-conciv-fom="27:812"
      className="flex shrink-0 flex-col items-start gap-12 rounded-[20px] bg-white p-8 shadow-[0_20px_50px_1px_#4048521a]"
    >
      <div data-conciv-fom="I27:812;28:1471" className="flex w-full items-start justify-between">
        <div data-conciv-fom="I27:812;28:1472" className="flex w-[264px] flex-col items-start gap-1 text-[#121212]">
          <span data-conciv-fom="I27:812;28:1473" className="w-full text-2xl leading-8 font-medium tracking-[-0.5px]">
            Latest Expenses
          </span>
          <span data-conciv-fom="I27:812;28:1474" className="w-full text-sm leading-[21px] opacity-50">
            Expenses summary from 1-12 Apr, 2024
          </span>
        </div>
        <div data-conciv-fom="I27:812;28:1475" className="flex w-[148px] shrink-0 flex-col items-start gap-[7px]">
          <span data-conciv-fom="I27:812;28:1476" className="w-full text-[32px] leading-[42px] text-[#121212]">
            $1,278.45
          </span>
          <div data-conciv-fom="I27:812;28:1477" className="flex w-[132px] items-center gap-1">
            <div data-conciv-fom="I27:812;28:1478" className="relative size-4 shrink-0 overflow-clip">
              <div className="absolute top-[3px] left-[4px] flex h-[10px] w-[7.115px] items-center justify-center">
                <Drawn node="I27:812;28:1479" art={art('arrow-up', 9, 12)} />
              </div>
            </div>
            <p
              data-conciv-fom="I27:812;28:1482"
              className="text-[13px] leading-[13px] whitespace-nowrap text-[#32d16d]"
            >
              <span className="font-semibold">2.1%</span>
              <span>{' vs last week'}</span>
            </p>
          </div>
        </div>
      </div>
      <div data-conciv-fom="I27:812;28:1483" className="flex w-full flex-col items-center gap-[37px]">
        <div data-conciv-fom="I27:812;28:1484" className="relative h-[171px] w-[658px]">
          {GRID_LINES.map((line) => (
            <div
              key={line.node}
              className="absolute left-0 flex h-0 w-[658px] items-center justify-center"
              style={{top: line.y}}
            >
              <Drawn node={`I27:812;${line.node}`} art={line.art} />
            </div>
          ))}
          {CHART_GROUPS.map((group) => (
            <div
              key={group.node}
              data-conciv-fom={`I27:812;${group.node}`}
              className="absolute"
              style={{left: group.x, top: group.y, width: group.w, height: group.h}}
            >
              <span
                data-conciv-fom={`I27:812;${group.label.node}`}
                className="absolute text-center text-[11px] leading-[11px] text-[#737b8b] opacity-50"
                style={{left: group.label.x, top: group.label.y, width: group.label.w}}
              >
                {group.label.text}
              </span>
              {group.bars.map((bar) => (
                <Drawn
                  key={bar.node}
                  node={`I27:812;${bar.node}`}
                  art={art(`bar-${bar.tone}-${bar.h}`, 8, bar.h)}
                  className="absolute"
                  style={{left: bar.x, top: bar.y}}
                />
              ))}
            </div>
          ))}
        </div>
        <div data-conciv-fom="I27:812;28:1541" className="flex w-full items-center justify-between">
          <div data-conciv-fom="I27:812;28:1542" className="flex items-center gap-[34px]">
            <div data-conciv-fom="I27:812;28:1543" className="relative h-[13px] w-[127px]">
              <Drawn node="I27:812;28:1544" art={art('dot-orange', 9, 9)} className="absolute top-[2px] left-0" />
              <span
                data-conciv-fom="I27:812;28:1545"
                className="absolute top-0 left-[17px] text-[13px] leading-[13px] whitespace-nowrap text-[#121212] opacity-70"
              >
                Current Expenses
              </span>
            </div>
            <div data-conciv-fom="I27:812;28:1546" className="relative h-[13px] w-[151px]">
              <Drawn node="I27:812;28:1547" art={art('dot-dark', 9, 9)} className="absolute top-[2px] left-0" />
              <span
                data-conciv-fom="I27:812;28:1548"
                className="absolute top-0 left-[17px] text-[13px] leading-[13px] whitespace-nowrap text-[#121212] opacity-70"
              >
                Compare to last week
              </span>
            </div>
          </div>
          <button
            type="button"
            data-conciv-fom="I27:812;28:1549"
            className="flex h-[38px] w-[109px] shrink-0 items-center justify-center rounded-[5px] py-2 inset-ring-1 inset-ring-[#12121233] drop-shadow-[0_2px_1px_#4048520d]"
          >
            <span
              data-conciv-fom="I27:812;28:1549;9:6511"
              className="text-center text-[13px] leading-[20px] font-medium whitespace-nowrap text-[#121212]"
            >
              View Report
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}

function AccordionAvatar({
  node,
  image,
  photo,
}: {
  node: string
  image: string
  photo: {url: string; x: number; y: number; w: number; h: number}
}) {
  return (
    <div data-conciv-fom={node} className="relative size-10 shrink-0 overflow-clip rounded-full">
      <img
        data-conciv-fom={image}
        src={photo.url}
        alt=""
        className="absolute max-w-none object-cover"
        style={{left: photo.x, top: photo.y, width: photo.w, height: photo.h}}
      />
    </div>
  )
}

function Reimbursement() {
  return (
    <div data-conciv-fom="42:1380" className="flex shrink-0 flex-col items-start">
      <div
        data-conciv-fom="I42:1380;42:1078"
        className="flex w-full items-center justify-between pb-6 shadow-[inset_0_-1px_#1212120d]"
      >
        <span
          data-conciv-fom="I42:1380;42:1079"
          className="text-2xl leading-8 font-medium tracking-[-0.5px] whitespace-nowrap text-[#121212]"
        >
          Reimbursement
        </span>
        <span
          data-conciv-fom="I42:1380;42:1080"
          className="text-sm leading-[21px] font-medium whitespace-nowrap text-[#de4a28]"
        >
          See All
        </span>
      </div>
      <div data-conciv-fom="I42:1380;42:1081" className="flex w-full flex-col items-start gap-2 pt-6">
        <div data-conciv-fom="I42:1380;42:1081;10:1228" className="flex w-full items-start justify-between">
          <div data-conciv-fom="I42:1380;42:1081;10:1229" className="flex items-center gap-[15px]">
            <AccordionAvatar
              node="I42:1380;42:1081;10:1545"
              image="I42:1380;42:1081;10:1545;10:1462"
              photo={{url: '/dashboard-a/photo-female.png', x: -38.1395, y: -49.3023, w: 111.628, h: 166.427}}
            />
            <div data-conciv-fom="I42:1380;42:1081;10:1233" className="flex flex-col items-start">
              <span
                data-conciv-fom="I42:1380;42:1081;10:1234"
                className="text-sm leading-[22px] font-medium whitespace-nowrap text-[#121212]"
              >
                Samantha William
              </span>
              <span
                data-conciv-fom="I42:1380;42:1081;10:1235"
                className="w-full text-[13px] leading-[21px] text-[#737b8b]"
              >
                $1,156
              </span>
            </div>
          </div>
          <div data-conciv-fom="I42:1380;42:1081;10:1236" className="flex flex-1 items-center justify-end gap-4">
            <div
              data-conciv-fom="I42:1380;42:1081;10:1725"
              className="flex h-6 w-20 shrink-0 items-center justify-center rounded-[12px] bg-[#2f292b] px-4 py-1"
            >
              <span
                data-conciv-fom="I42:1380;42:1081;10:1725;9:6381"
                className="text-[12px] leading-[16px] font-medium whitespace-nowrap text-white"
              >
                Status
              </span>
            </div>
            <Drawn node="I42:1380;42:1081;10:1239" art={art('chevron-up', 24, 24)} />
          </div>
        </div>
        <div data-conciv-fom="I42:1380;42:1081;10:1241" className="flex w-full items-center justify-center pl-[58px]">
          <span
            data-conciv-fom="I42:1380;42:1081;6:5597"
            className="w-[285px] text-[13px] leading-[19px] text-[#737b8b]"
          >
            Expenses for business trip to Madrid. Flight ticket, hotel for 2 days and for conference ticket entrance.
          </span>
        </div>
        <div
          data-conciv-fom="I42:1380;42:1081;10:1242"
          className="flex w-full items-center justify-between pt-2 pb-6 pl-[58px]"
        >
          <div data-conciv-fom="I42:1380;42:1081;6:5599" className="flex items-center gap-2">
            <Drawn node="I42:1380;42:1081;6:5600" art={art('icon-clock', 24, 24)} />
            <span
              data-conciv-fom="I42:1380;42:1081;6:5601"
              className="text-[13px] leading-[21px] whitespace-nowrap text-[#737b8b]"
            >
              2 days ago
            </span>
          </div>
          <span
            data-conciv-fom="I42:1380;42:1081;6:5604"
            className="text-sm leading-[22px] font-medium whitespace-nowrap text-[#272f43]"
          >
            See Detail
          </span>
        </div>
        <div className="flex h-0 w-full items-center justify-center">
          <Drawn node="I42:1380;42:1081;10:1248" art={art('divider-344', 344, 1)} />
        </div>
      </div>
      <div data-conciv-fom="I42:1380;42:1082" className="flex w-full flex-col items-start gap-6 pt-6">
        <div data-conciv-fom="I42:1380;42:1082;10:1226" className="flex w-full items-start justify-between">
          <div data-conciv-fom="I42:1380;42:1082;6:4789" className="flex items-center gap-[15px]">
            <AccordionAvatar
              node="I42:1380;42:1082;10:1556"
              image="I42:1380;42:1082;10:1556;10:1411"
              photo={{url: '/dashboard-a/photo-male-1.png', x: -7.4419, y: -19.5349, w: 55.814, h: 76.814}}
            />
            <div data-conciv-fom="I42:1380;42:1082;6:4793" className="flex w-[101px] flex-col items-start">
              <span
                data-conciv-fom="I42:1380;42:1082;6:4794"
                className="text-sm leading-[22px] font-medium whitespace-nowrap text-[#121212]"
              >
                Robert Wise
              </span>
              <span
                data-conciv-fom="I42:1380;42:1082;6:4795"
                className="w-full text-[13px] leading-[21px] text-[#737b8b]"
              >
                $1,156
              </span>
            </div>
          </div>
          <div data-conciv-fom="I42:1380;42:1082;10:1224" className="flex flex-1 items-center justify-end gap-4">
            <div
              data-conciv-fom="I42:1380;42:1082;10:1719"
              className="flex h-6 w-20 shrink-0 items-center justify-center rounded-[12px] bg-[#fd6f41] px-4 py-1"
            >
              <span
                data-conciv-fom="I42:1380;42:1082;10:1719;9:6379"
                className="text-[12px] leading-[16px] font-medium whitespace-nowrap text-white"
              >
                Status
              </span>
            </div>
            <Drawn node="I42:1380;42:1082;6:4798" art={art('chevron-down', 24, 24)} />
          </div>
        </div>
        <div className="flex h-0 w-full items-center justify-center">
          <Drawn node="I42:1380;42:1082;10:1250" art={art('divider-344', 344, 1)} />
        </div>
      </div>
      <div data-conciv-fom="I42:1380;42:1083" className="flex w-full flex-col items-start gap-6 pt-6">
        <div data-conciv-fom="I42:1380;42:1083;10:1378" className="flex w-full items-start justify-between">
          <div data-conciv-fom="I42:1380;42:1083;10:1379" className="flex items-center gap-[15px]">
            <AccordionAvatar
              node="I42:1380;42:1083;10:1567"
              image="I42:1380;42:1083;10:1567;10:1459"
              photo={{url: '/dashboard-a/photo-male-2.png', x: -149.767, y: -53.953, w: 279.07, h: 186.34}}
            />
            <div data-conciv-fom="I42:1380;42:1083;10:1383" className="flex w-[101px] flex-col items-start">
              <span
                data-conciv-fom="I42:1380;42:1083;10:1384"
                className="text-sm leading-[22px] font-medium whitespace-nowrap text-[#121212]"
              >
                Jack Summer
              </span>
              <span
                data-conciv-fom="I42:1380;42:1083;10:1385"
                className="w-full text-[13px] leading-[21px] text-[#737b8b]"
              >
                $1,156
              </span>
            </div>
          </div>
          <div data-conciv-fom="I42:1380;42:1083;10:1386" className="flex flex-1 items-center justify-end gap-4">
            <div
              data-conciv-fom="I42:1380;42:1083;10:1733"
              className="flex h-6 w-20 shrink-0 items-center justify-center rounded-[12px] bg-[#2f292b] px-4 py-1"
            >
              <span
                data-conciv-fom="I42:1380;42:1083;10:1733;9:6381"
                className="text-[12px] leading-[16px] font-medium whitespace-nowrap text-white"
              >
                Status
              </span>
            </div>
            <Drawn node="I42:1380;42:1083;10:1389" art={art('chevron-down', 24, 24)} />
          </div>
        </div>
      </div>
    </div>
  )
}

function SchedulePayment() {
  return (
    <div data-conciv-fom="42:1758" className="flex h-[340px] w-[346px] shrink-0 flex-col items-start gap-6">
      <div data-conciv-fom="I42:1758;41:2010" className="flex w-full items-center gap-[76px]">
        <span
          data-conciv-fom="I42:1758;41:2011"
          className="text-2xl leading-8 font-medium tracking-[-0.5px] whitespace-nowrap text-[#121212]"
        >
          Scheduled Payment
        </span>
        <span
          data-conciv-fom="I42:1758;41:2012"
          className="text-sm leading-[21px] font-medium whitespace-nowrap text-[#fd6f41]"
        >
          See All
        </span>
      </div>
      <div data-conciv-fom="I42:1758;41:2013" className="flex w-full flex-col items-start">
        {SCHEDULE_ROWS.map((row) => (
          <div
            key={row.node}
            data-conciv-fom={`I42:1758;${row.node}`}
            className="flex w-full flex-wrap items-start justify-between py-4 shadow-[inset_0_1px_#1212120d]"
          >
            <div data-conciv-fom={`I42:1758;${row.node};6:4764`} className="flex items-center gap-[15px]">
              <div
                data-conciv-fom={`I42:1758;${row.node};12:716`}
                className="flex size-[43px] shrink-0 flex-col items-center justify-center gap-2 rounded-[21.5px]"
                style={{backgroundColor: row.tone}}
              >
                <span
                  data-conciv-fom={`I42:1758;${row.node};12:716;${row.xx}`}
                  className="w-full text-center text-sm leading-[22px] font-semibold text-white"
                >
                  {row.initials}
                </span>
              </div>
              <div data-conciv-fom={`I42:1758;${row.node};6:4767`} className="flex flex-col items-start">
                <span
                  data-conciv-fom={`I42:1758;${row.node};6:4768`}
                  className="w-[182px] text-sm leading-[22px] font-medium text-[#121212]"
                >
                  {row.title}
                </span>
                <span
                  data-conciv-fom={`I42:1758;${row.node};6:4769`}
                  className="w-full text-[13px] leading-[21px] text-[#737b8b]"
                >
                  {row.when}
                </span>
              </div>
            </div>
            <span
              data-conciv-fom={`I42:1758;${row.node};6:4770`}
              className="text-sm leading-[22px] font-medium whitespace-nowrap text-[#121212] opacity-60"
            >
              {row.amount}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

function PremiumCard() {
  return (
    <div data-conciv-fom="23:1515" className="relative h-[340px] w-[346px] shrink-0 overflow-clip">
      <Drawn node="23:1516" art={art('card-bg', 346, 340)} className="absolute top-0 left-0" />
      <div
        data-conciv-fom="103:1608"
        className="absolute top-[-20px] left-[193px] flex size-[79px] items-center justify-center"
      >
        <Drawn art={art('sparkle-79', 90, 90)} />
      </div>
      <div
        data-conciv-fom="103:1609"
        className="absolute top-[-6px] left-[228px] flex h-[134.115px] w-[121.807px] items-center justify-center"
      >
        <Drawn art={art('vector-20', 106.11, 123.516)} className="rotate-[-165deg]" />
      </div>
      <div
        data-conciv-fom="103:1607"
        className="absolute top-[102px] left-[307px] flex size-[51px] items-center justify-center"
      >
        <Drawn art={art('arc-51', 62, 62)} />
      </div>
      <div data-conciv-fom="103:1573" className="absolute top-[15.691px] left-8 h-[145.618px] w-[142px]">
        <div
          data-conciv-fom="103:1574"
          className="absolute top-[2.62px] left-[3.48px] flex h-[142.835px] w-[132.37px] items-center justify-center"
        >
          <Drawn art={art('illustration', 134, 144)} />
        </div>
      </div>
      <div data-conciv-fom="23:1517" className="absolute top-[172px] left-8 flex w-[281px] flex-col items-start gap-4">
        <div data-conciv-fom="23:1518" className="flex flex-col items-start gap-1 text-[#2f292b]">
          <span data-conciv-fom="23:1519" className="w-[282px] text-2xl leading-8 font-medium tracking-[-0.5px]">
            Go Premium
          </span>
          <span data-conciv-fom="103:1603" className="w-[280px] text-sm leading-[21px] opacity-70">
            {'Unlock more features with premium membership you can '}
          </span>
        </div>
        <button
          type="button"
          data-conciv-fom="23:1521"
          className="flex h-[42px] w-[282px] items-center justify-center gap-2 rounded-[20px] bg-[#2f292b] py-2.5"
        >
          <span
            data-conciv-fom="I23:1521;9:6543"
            className="text-sm leading-[22px] font-semibold whitespace-nowrap text-white"
          >
            Unlock Premium
          </span>
        </button>
      </div>
    </div>
  )
}

function CategoryCard() {
  return (
    <div
      data-conciv-fom="42:1866"
      className="flex h-[340px] shrink-0 flex-col items-start gap-6 rounded-[20px] bg-[#fd6f41] p-8"
    >
      <div
        data-conciv-fom="I42:1866;41:856"
        className="flex w-full items-center justify-between pb-6 shadow-[inset_0_-1px_#ffffff33]"
      >
        <span
          data-conciv-fom="I42:1866;41:857"
          className="text-2xl leading-8 font-medium tracking-[-0.5px] whitespace-nowrap text-white"
        >
          Category
        </span>
        <span
          data-conciv-fom="I42:1866;41:858"
          className="text-sm leading-[21px] font-medium whitespace-nowrap text-white"
        >
          See All
        </span>
      </div>
      <div data-conciv-fom="I42:1866;41:860" className="flex w-full flex-col items-start gap-8">
        {CATEGORY_ROWS.map((row) => (
          <div key={row.node} data-conciv-fom={`I42:1866;${row.node}`} className="relative h-[43px] w-[280px]">
            <div
              data-conciv-fom={`I42:1866;${row.row}`}
              className="absolute top-0 left-0 flex w-full items-center justify-between"
            >
              <span
                data-conciv-fom={`I42:1866;${row.labelNode}`}
                className="text-base leading-[21px] whitespace-nowrap text-white"
              >
                {row.label}
              </span>
              <span
                data-conciv-fom={`I42:1866;${row.amountNode}`}
                className="text-sm leading-[21px] whitespace-nowrap text-white opacity-70"
              >
                {row.amount}
              </span>
            </div>
            <Drawn
              node={`I42:1866;${row.bar}`}
              art={art(`progress-${row.fill}`, 280, 8)}
              className="absolute top-[35px] left-0"
            />
          </div>
        ))}
      </div>
    </div>
  )
}

function DashboardA() {
  return (
    <div
      data-conciv-fom="27:700"
      className="relative flex w-full items-start justify-between bg-[#ecf1f4] font-['Inter']"
    >
      <Sidebar />
      <div data-conciv-fom="27:699" className="flex flex-1 flex-col items-start">
        <Header />
        <div data-conciv-fom="27:698" className="flex w-full items-start gap-8 pr-[60px] pl-10">
          <ChartCard />
          <Reimbursement />
        </div>
        <div data-conciv-fom="27:686" className="flex w-full items-start gap-8 pt-8 pr-[60px] pl-10">
          <SchedulePayment />
          <PremiumCard />
          <CategoryCard />
        </div>
      </div>
    </div>
  )
}
