const cream = 'var(--meridian-key-light)'
const gold = 'var(--hardware-brass-glint)'
const red = 'var(--hardware-red-shadow)'
const wine = 'var(--hardware-red-recess)'
const sun = 'var(--hardware-lamp-core)'
const orange = 'var(--hardware-brass-face)'

export function Crest() {
  return (
    <g strokeWidth="2">
      <path d="M-52 27C-49 0-11-39 18-21C28-23 40-18 39-10C54-8 55 6 49 5Q45 4 48 1Q44-6 38-6M-52 27Q-45-11-9-13C12-22 17-4 12 1Q7 5 5 0Q8-4 0-7Q-14-11-25 8M-49 19Q-34-14-6-8M19-21Q31-16 31-7Q30 1 24-2Q30-5 22-10Q18-14 11-13M-38 28Q-37 8-19-3M-25 30Q-24 12-9 2M-12 28Q-13 16-2 9" />
      <path
        fill="currentColor"
        stroke="none"
        d="M-47 9Q-17-40 19-21Q-11-32-40 7Q-10-24 10-10Q-8-16-21-6Q-37-1-47 9M15-19Q32-17 29-5Q25-14 15-12Z"
      />
    </g>
  )
}

export function Hibiscus() {
  return (
    <g strokeWidth="2.5">
      <path d="M-12-18C-35-45-4-63 4-49C19-62 34-38 22-23C43-32 58-16 46-6C57 5 47 16 35 15C55 31 39 47 25 43C21 56 7 54 1 45C-8 59-31 51-30 40C-47 41-48 18-35 10C-57 7-60-9-52-14C-56-26-29-32-12-18Z" />
      <path
        fill="currentColor"
        stroke="none"
        d="M-4 3Q-11-9-38-11Q-14-13-4 3M-3 6Q-17-1-30 5Q-16-4-3 6M-2 0Q-18-16-11-36Q-10-18-2 0M1-7Q3-31 10-35Q5-28 1-7M7 0Q22-19 36-14Q23-13 7 0M6 5Q26-4 40 9Q24 2 6 5M6 8Q25 16 26 29Q19 16 6 8M1 10Q11 24 2 38Q5 21 1 10M-3 9Q-15 21-14 35Q-11 25-3 9M-6 8Q-22 7-33 18Q-21 11-6 8"
      />
      <path stroke={gold} strokeWidth="4" d="M0 5Q14-26 19-23" />
      <path d="M0 5Q14-26 19-23" />
      <path stroke={gold} strokeWidth="3" d="M16-25h.3M19-20h.2M13-22h.2" />
    </g>
  )
}

export const pacific = {
  crest: <Crest />,
  spray: <path strokeWidth="1.8" d="M-13 26Q-33 2-5-28M2 25Q-15 3 8-23M9 3Q12-10 25-10" />,
  breaker: (
    <g transform="scale(-1 1)">
      <Crest />
    </g>
  ),
  blossom: <Hibiscus />,
  swell: (
    <g strokeWidth="1.8">
      <path d="M-96 19Q-69-11-43 0M-65 10Q-50-6-40 2Q-32 11-36 12Q-42 14-39 8M-46 0Q-29-14-12-8Q1-1-5 5Q-9 8-11 5Q-6 2-17-2M-32-5Q-4-26 22-11Q40-3 36 14Q34 19 27 16Q37 10 24 2M22-11Q45-13 48 0Q65-4 72 4Q87 3 88 15Q99 20 93 22M48 0Q60 2 60 9M72 4Q78 8 73 14M-27 17Q-20 7-11 4M-7 18Q-1 7 8 5M8-9Q25-5 20 4Q17 7 14 5" />
      <path
        fill="currentColor"
        stroke="none"
        d="M-93 17Q-73-9-43-2Q-15-27 22-12Q39-15 49-1Q27-12 16-8Q-16-17-41 2Q-69-6-93 17"
      />
    </g>
  ),
  wing: (
    <path
      stroke="none"
      fill="currentColor"
      d="M-42 0Q-23-10-6 6Q16-17 42-6Q19-11-3 9L3 12L-7 16L-17 14L-11 10Q-25-1-42 0Z"
    />
  ),
  ripple: <path d="M-49 6Q-25-9-8-3Q11 5 24-6Q33-12 48-7M-15-5Q10-1 19-7M18 1Q25 1 32-5" strokeWidth="2" />,
  curl: (
    <path
      d="M-29 18Q-12-24 18-12Q30-8 25 1Q22 6 19 2Q16-7 6-2M-24 15Q-6-7 3 6Q8 12 0 20M-7 13Q-5 21-15 30"
      strokeWidth="3.5"
    />
  ),
}

export function Marigold() {
  return (
    <g stroke={red} strokeWidth="2.4">
      {Array.from({ length: 10 }, (_, i) => (
        <g key={i} transform={`rotate(${i * 36})`}>
          <path fill={sun} d="M0 1C-7-13-27-40-8-46Q-1-55 9-46C27-40 8-13 0 1Z" />
          <path stroke={gold} fill={orange} d="M0-5Q-20-39-8-41Q0-49 7-40Q18-37 0-5Z" />
          <path stroke="none" fill={cream} d="M0-10Q-8-37-2-39L0-26L6-39Q9-34 0-10" />
          <path strokeWidth="1.4" d="M0-5L-7-28M0-5L6-31" />
        </g>
      ))}
      <path fill={gold} d="M0 0Q-24-9-14-18Q-8-22-6-15Q-8-25 0-26Q9-22 6-15Q19-24 17-13Q15-4 0 0Z" />
      <path fill={orange} d="M0 0Q-10-17 0-20Q10-15 0 0Z" />
    </g>
  )
}

export function Paisley() {
  return (
    <g strokeWidth="2.6">
      <path
        stroke={red}
        fill="var(--hardware-brass-stripe)"
        d="M-28 55C-55-8-3-63 33-46C54-32 29-7 10 2Q-23 20-28 55Z"
      />
      <path stroke={gold} d="M-28 43C-43-17 9-53 30-40C45-29 25-14 7-4Q-23 13-28 43Z" />
      <path stroke={wine} fill={red} d="M-25 21Q-12-35 20-34Q42-28 9-10Q-17 5-25 21Z" />
      <path stroke={gold} strokeDasharray="2 5" d="M-38 33C-49-19 1-70 38-47" />
      <path stroke={red} d="M-24 47C-15 15 13 6 18 24Q20 36 9 32Q4 29 9 24Q-6 13-24 47" />
      <path stroke={gold} d="M-22 46Q-7 22 6 29Q17 40 23 28Q28 13 11 11Q-3 9-14 22" />
      <path
        stroke={gold}
        d="M-42 22Q-65-39-52-42Q-41-43-48-30Q-48-38-52-35M-41 4Q-45-51-34-54Q-23-55-29-43M-38 42Q-56 33-54 23Q-52 16-48 28Z"
      />
      {[
        [-13, 1],
        [-6, -9],
        [4, -16],
        [14, -23],
        [23, -28],
      ].map(([x, y]) => (
        <path
          key={x}
          transform={`translate(${x} ${y})`}
          fill={sun}
          stroke={gold}
          strokeWidth="1"
          d="M0-4L4 0L0 4L-3 0Z"
        />
      ))}
    </g>
  )
}

export function Plume() {
  return (
    <g strokeWidth="2.5">
      <path stroke={wine} fill={red} d="M48 20C21-31-26-29-24 4C-21 26 7 15-1 6Q-9 15-12 6Q-13-14 13-6Q30-1 48 20Z" />
      <path stroke={sun} d="M38 10Q-3-27-18-2Q-23 13-9 13M-18 7Q-11-12 9-6" />
      <path stroke={cream} d="M46 20Q16-7 0 1M39 19Q25 8 8 13M-8 7Q-12-3 3-7" />
      <path stroke={red} d="M41 7Q12-32 27-28Q33-27 33-22M-32-12Q-38-21-31-19Q-26-15-32-12" />
      <path stroke={gold} d="M-32 17Q-47-21-61-11Q-69-4-54 1ZM-58-7Q-49-6-41 7" />
    </g>
  )
}

export const desert = {
  marigold: <Marigold />,
  lotus: (
    <g stroke={red} strokeWidth="2.6" fill={orange}>
      {[-77, 77, -58, 58, -37, 37, -19, 19, 0].map((a) => (
        <g key={a} transform={`rotate(${a})`}>
          <path d="M0 0Q-22-28 0-44Q21-28 0 0Z" />
          <path fill={sun} stroke={gold} strokeWidth="1.3" d="M0-4Q-10-18 0-35Q9-17 0-4Z" />
          <path d="M0-6V-21" />
        </g>
      ))}
      <circle r="10" fill={sun} />
    </g>
  ),
  plume: <Plume />,
  scroll: (
    <g strokeWidth="2">
      <path stroke={wine} fill={red} d="M-32 15Q-23-20 6-17C42-12 23 23 9 9Q3 2 12-3Q15 5 19 1C15-16-17-8-32 15Z" />
      <path stroke={gold} d="M-30 15C-13-24 31-15 19 5Q15 9 12 4M-37 12Q-28-19 0-21" />
      <path stroke={red} d="M-24 14Q-5-5 1 7Q1 15-5 9" />
    </g>
  ),
  sidePlume: (
    <g strokeWidth="2.5">
      <path
        stroke={wine}
        fill={red}
        d="M-35 27C-29-29 28-40 40-12C50 19 9 21 14 0Q18-7 25-3Q19 6 29 3C44-18-10-30-35 27Z"
      />
      <path stroke={sun} d="M-32 26Q-13-33 28-18Q43-10 34 3Q25 15 20 5" />
      <path stroke={cream} strokeDasharray="2 4" d="M-38 23Q-28-39 28-29" />
      <path stroke={gold} d="M-44 24Q-33-20-40-36Q-51-53-35-53M-25 26Q-20 4 9-8Q-4 8 14 24M-30 22Q-26-1 1-11" />
      <path stroke={sun} d="M-17 25L-9 13L-4 24M-13 12L-9 7L-4 11" />
    </g>
  ),
  paisley: <Paisley />,
  vine: (
    <g strokeWidth="2.5">
      <path
        stroke={red}
        d="M8 119C-23 73 9 67-5 56Q-18 49-13 71M6 108Q-19 92 0 81M4 50Q-7 53-12 44Q-17 27-6 32Q1 35-6 41Q-7 37-10 39"
      />
      <path
        stroke={gold}
        d="M0 52Q-20 33-8 22Q6 14-2 32M0 12Q-14-20-8-25Q-3-29-5-15M2-72Q-1-113-17-118Q-19-92-4-85Q-16-103-10-106M-1-60Q-12-85-15-77Q-17-68-8-70"
      />
      <path stroke={wine} d="M1 0Q-1-64-12-56Q-22-49-9-45Q-10-50-13-50M-2-13Q-12-46-15-31Q-15-26-10-29" />
    </g>
  ),
}

export const velvet = {
  compass: (
    <path
      fill={gold}
      stroke="none"
      d="M0-28L2-6L10-13L5-2L22 0L5 2L11 11L2 6L0 33L-2 6L-10 12L-5 2L-22 0L-5-2L-10-12L-2-6Z"
    />
  ),
  crown: (
    <g strokeWidth="2">
      {[-1, 1].map((sign) => (
        <g key={sign} transform={`scale(${sign} 1)`}>
          <path stroke={gold} fill="var(--hardware-brass-light)" d="M0 5H-74Q-82-26-52-26Q-48-40-31-37Q-24-49 0-46Z" />
          <path d="M-7 4L-13-46M-16 4L-33-38M-24 5Q-38-20-52-26M-33 2Q-47-13-67-16" />
          <path d="M-94 6Q-68-24-30 0" />
          <path stroke={cream} d="M0 0V-46M-12 1L-30-37M-21 3L-49-30" />
        </g>
      ))}
    </g>
  ),
  rays: (
    <g strokeWidth="2.2">
      <path d="M-25-105L-3-62M-26-73L-3-21M-26 37L-7 93M-25 73L40 218M-26 149L30 221M-26 176L18 221" />
      <path stroke={gold} d="M-21 3L-6 63" />
    </g>
  ),
  saxophone: (
    <g fill="currentColor" stroke="none">
      <path d="M-34-64L-23-71C-2-85 18-78 15-55L3 36C1 53 23 56 24 36Q26 13 10-3L46-8Q34 7 43 34C53 83-24 86-19 34L6-57Q9-79-20-65L-32-59Z" />
      <path d="M-36-60L-41-62L-23-74L-19-66Z" />
      <path
        fill={gold}
        d="M-16-71Q15-88 10-54L-12 33Q-19 60 10 66Q-13 65-16 40L8-56Q13-79-16-71M16 0Q29 17 27 39Q34 31 28 0Z"
      />
      <path stroke={gold} strokeWidth="1.6" fill="none" d="M9-46L-9 36M-13 35L1 37M-3-18L11-15M4-45L15-43" />
      {[-35, -25, -8, 3, 14, 25].map((y) => (
        <circle key={y} cx={-y * 0.21} cy={y} r="3.3" fill={gold} />
      ))}
      <g transform="rotate(-14 27 -5)">
        <ellipse cx="27" cy="-5" rx="22" ry="8" stroke={gold} strokeWidth="2" />
        <path d="M10-6Q25-16 44-6Q27-11 10-6" fill={cream} />
      </g>
      <path stroke={gold} strokeWidth="2" fill="none" d="M39 34Q44 54 24 61" />
    </g>
  ),
  bass: (
    <g fill="currentColor" stroke="none">
      <path d="M-4-81Q-12-91-1-94Q9-94 4-82L5-67L3-64L5-30C20-25 33-20 29-3Q20 8 32 19C57 49 26 70 0 65C-28 70-56 48-32 19Q-20 8-29-3C-33-20-20-25-5-30L-3-64L-5-67Z" />
      <path d="M0 63V77M-9-77H9M-8-70H8" stroke="currentColor" strokeWidth="3" />
      <circle cy="-88" r="2.6" fill={gold} />
      <path
        fill={gold}
        d="M-9-24Q-31-16-23 1Q-23-15-9-24M-29 22Q-50 48-15 59Q-37 48-29 22M14 59Q41 47 31 27Q48 52 14 59"
      />
      <path stroke={gold} strokeWidth="1.45" fill="none" d="M-1-67L-4 33M1-67L4 33M-10 29H10M-7 37L0 60L7 37Z" />
      {[-1, 1].map((side) => (
        <path
          key={side}
          transform={`scale(${side} 1)`}
          fill={cream}
          d="M14 13C4 13 14 1 16 12Q17 20 21 27Q23 35 17 34Q12 32 18 29Q19 26 13 18Z"
        />
      ))}
    </g>
  ),
}
