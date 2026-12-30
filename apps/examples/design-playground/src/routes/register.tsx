import {Button} from '@/components/ui/button'
import {createFileRoute} from '@tanstack/react-router'

export const Route = createFileRoute('/register')({component: Register})

const FIELDS = [
  {name: 'name', label: 'Name*', type: 'text', placeholder: 'enter your name'},
  {name: 'email', label: 'Email*', type: 'email', placeholder: 'example@shadcnspace.com'},
  {name: 'password', label: 'Password*', type: 'password', placeholder: 'Enter your password'},
]

function Glow() {
  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute top-1/2 left-1/2 hidden -translate-x-1/2 -translate-y-1/2 xl:block"
      width="1440"
      height="870"
      viewBox="0 0 1440 870"
      fill="none"
    >
      <g clipPath="url(#register-glow)">
        <path
          d="M2653 105C2653 791.49 2096.49 1348 1410 1348C723.51 1348 167 791.49 167 105C167 -581.49 723.51 -1138 1410 -1138C2096.49 -1138 2653 -581.49 2653 105ZM1119.61 105C1119.61 265.376 1249.62 395.387 1410 395.387C1570.38 395.387 1700.39 265.376 1700.39 105C1700.39 -55.3765 1570.38 -185.387 1410 -185.387C1249.62 -185.387 1119.61 -55.3765 1119.61 105Z"
          fill="white"
          fillOpacity="0.1"
        />
      </g>
      <defs>
        <clipPath id="register-glow">
          <rect width="1440" height="870" fill="white" />
        </clipPath>
      </defs>
    </svg>
  )
}

function GoogleMark() {
  return (
    <svg aria-hidden className="size-4 shrink-0" viewBox="0 0 16 16" fill="none">
      <path
        d="M8.15876 6.51875H15.5988C15.8533 7.91492 15.7844 9.35084 15.3975 10.7163C15.0416 11.9719 14.3501 13.1067 13.3975 13.9988C12.5613 13.3463 11.7213 12.6988 10.885 12.0463C11.2996 11.7666 11.6535 11.4061 11.9254 10.9864C12.1973 10.5667 12.3817 10.0964 12.4675 9.60375H8.15876C8.15751 8.57625 8.15876 7.5475 8.15876 6.51875Z"
        fill="#587DBD"
      />
      <path
        d="M5.57372 0.526245C7.3023 -0.067184 9.18196 -0.0508623 10.9 0.572495C11.8435 0.925699 12.708 1.46179 13.4437 2.14999C13.1937 2.41749 12.93 2.66749 12.675 2.92749C12.19 3.41166 11.7054 3.89416 11.2212 4.37499C10.7385 3.91342 10.1547 3.57098 9.51622 3.37499C8.69919 3.1283 7.82999 3.1114 7.00399 3.32617C6.178 3.54094 5.42711 3.97907 4.83372 4.59249C4.31576 5.11941 3.9235 5.75652 3.68622 6.45624L1.09497 4.44999C2.02248 2.6107 3.62841 1.20377 5.57372 0.526245Z"
        fill="#E33629"
      />
      <path
        d="M0.40756 6.4375C0.546836 5.74724 0.778064 5.07878 1.09506 4.45L3.68631 6.46125C3.34733 7.4595 3.34733 8.54174 3.68631 9.54C2.82298 10.2067 1.95923 10.8767 1.09506 11.55C0.301498 9.97039 0.0594757 8.17062 0.40756 6.4375Z"
        fill="#F8BD00"
      />
      <path
        d="M1.09375 11.55C1.95792 10.8833 2.82167 10.2133 3.685 9.54001C4.01901 10.5203 4.65426 11.3699 5.5 11.9675C6.02751 12.3403 6.62691 12.5992 7.26 12.7275C7.88382 12.8435 8.52368 12.8435 9.1475 12.7275C9.7695 12.6222 10.3626 12.388 10.8888 12.04C11.725 12.6925 12.565 13.34 13.4013 13.9925C12.4861 14.8247 11.3705 15.4049 10.1638 15.6763C8.83176 15.9894 7.44366 15.9744 6.11875 15.6325C5.07088 15.3527 4.09209 14.8595 3.24375 14.1838C2.34583 13.4709 1.61244 12.5725 1.09375 11.55Z"
        fill="#319F43"
      />
    </svg>
  )
}

function GithubMark() {
  return (
    <svg aria-hidden className="size-4 shrink-0" viewBox="0 0 16 16" fill="none">
      <path
        d="M8.11505 1C3.97341 1 0.61499 4.32806 0.61499 8.43356C0.61499 11.7179 2.76397 14.5044 5.74399 15.4873C6.11882 15.5561 6.25645 15.326 6.25645 15.1296C6.25645 14.9524 6.24942 14.3668 6.24626 13.7457C4.15974 14.1953 3.71946 12.8686 3.71946 12.8686C3.37827 12.0094 2.88667 11.7809 2.88667 11.7809C2.20622 11.3196 2.938 11.3291 2.938 11.3291C3.6911 11.3815 4.08767 12.0951 4.08767 12.0951C4.75663 13.2315 5.84226 12.903 6.27022 12.713C6.33755 12.2326 6.5319 11.9046 6.74642 11.719C5.08054 11.5311 3.32935 10.8936 3.32935 8.04534C3.32935 7.23375 3.62231 6.5706 4.10208 6.05002C4.02421 5.86279 3.76751 5.10678 4.17474 4.08281C4.17474 4.08281 4.80456 3.88304 6.23782 4.84481C6.83606 4.68011 7.47767 4.59753 8.11505 4.59468C8.75243 4.59753 9.39456 4.68005 9.99392 4.84481C11.4254 3.8831 12.0544 4.08287 12.0544 4.08287C12.4626 5.10672 12.2058 5.86285 12.1279 6.05002C12.6088 6.5706 12.8998 7.23375 12.8998 8.04534C12.8998 10.9004 11.1452 11.5291 9.47513 11.7131C9.74413 11.9438 9.98384 12.3962 9.98384 13.0897C9.98384 14.0843 9.97517 14.8848 9.97517 15.1296C9.97517 15.3275 10.1102 15.5593 10.4903 15.4862C13.4687 14.5023 15.615 11.7169 15.615 8.43362C15.615 4.32806 12.257 1 8.11505 1Z"
        fill="#161614"
      />
    </svg>
  )
}

function Register() {
  return (
    <main className="relative flex w-full flex-col items-center justify-center gap-8 overflow-clip bg-primary px-4 py-8 xl:gap-12 xl:p-20">
      <Glow />
      <div className="contents xl:flex xl:w-full xl:max-w-[1280px] xl:items-center xl:justify-center xl:gap-6 xl:px-16">
        <form className="relative flex w-full flex-col items-start gap-6 rounded-[12px] border bg-card px-6 py-8 shadow-xs xl:max-w-[524px] xl:p-12">
          <div className="flex w-full items-center justify-center">
            <span className="flex size-10 items-center justify-center rounded-full bg-primary text-sm font-medium text-primary-foreground">
              sh
            </span>
          </div>
          <div className="flex w-full flex-col items-center justify-center gap-1 text-center">
            <h1 className="w-full text-2xl leading-8 font-medium tracking-[-1px] text-card-foreground">
              Signup to Shadcn Space
            </h1>
            <p className="w-full text-sm text-muted-foreground">Signup to your account now</p>
          </div>
          <div className="flex w-full flex-col items-start gap-3 xl:flex-row">
            <button
              type="button"
              className="flex h-9 w-full items-center justify-center gap-2 rounded-md border bg-background px-4 text-sm font-medium text-card-foreground shadow-xs xl:flex-1"
            >
              <GoogleMark />
              Sign up with Google
            </button>
            <button
              type="button"
              className="flex h-9 w-full items-center justify-center gap-2 rounded-md border bg-background px-4 text-sm font-medium text-card-foreground shadow-xs xl:flex-1"
            >
              <GithubMark />
              Sign up with Github
            </button>
          </div>
          <div className="flex w-full items-center gap-4">
            <span className="h-px flex-1 bg-border" />
            <span className="text-sm whitespace-nowrap text-muted-foreground">or sign up with</span>
            <span className="h-px flex-1 bg-border" />
          </div>
          <div className="flex w-full flex-col items-start gap-4">
            {FIELDS.map(({name, label, type, placeholder}) => (
              <div key={name} className="flex w-full flex-col items-start gap-1.5">
                <label className="text-sm text-muted-foreground" htmlFor={`register-${name}`}>
                  {label}
                </label>
                <input
                  id={`register-${name}`}
                  name={name}
                  type={type}
                  placeholder={placeholder}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-card-foreground shadow-xs placeholder:text-muted-foreground"
                />
              </div>
            ))}
          </div>
          <div className="flex w-full flex-col items-start gap-4">
            <Button size="lg" className="w-full px-5" type="submit">
              Sign up
            </Button>
            <div className="flex w-full items-center justify-center gap-1">
              <span className="text-sm text-muted-foreground">Already have an account?</span>
              <a className="text-sm font-medium text-foreground" href="/login">
                Sign In
              </a>
            </div>
          </div>
        </form>
      </div>
    </main>
  )
}
