import {createFileRoute} from '@tanstack/react-router'
import {Checkbox} from 'radix-ui'
import {Button} from '@/components/ui/button'

export const Route = createFileRoute('/login')({component: Login})

const MARK_S =
  'M25.2992 26.2688C24.0576 26.2688 23.04 26 22.2464 25.4624C21.4528 24.9248 20.9728 24.1568 20.8064 23.1584L23.0336 22.5824C23.1232 23.0304 23.2704 23.3824 23.4752 23.6384C23.6928 23.8944 23.9552 24.08 24.2624 24.1952C24.5824 24.2976 24.928 24.3488 25.2992 24.3488C25.8624 24.3488 26.2784 24.2528 26.5472 24.0608C26.816 23.856 26.9504 23.6064 26.9504 23.312C26.9504 23.0176 26.8224 22.7936 26.5664 22.64C26.3104 22.4736 25.9008 22.3392 25.3376 22.2368L24.8 22.1408C24.1344 22.0128 23.5264 21.84 22.976 21.6224C22.4256 21.392 21.984 21.0784 21.6512 20.6816C21.3184 20.2848 21.152 19.7728 21.152 19.1456C21.152 18.1984 21.4976 17.4752 22.1888 16.976C22.88 16.464 23.7888 16.208 24.9152 16.208C25.9776 16.208 26.8608 16.4448 27.5648 16.9184C28.2688 17.392 28.7296 18.0128 28.9472 18.7808L26.7008 19.472C26.5984 18.9856 26.3872 18.64 26.0672 18.4352C25.76 18.2304 25.376 18.128 24.9152 18.128C24.4544 18.128 24.1024 18.2112 23.8592 18.3776C23.616 18.5312 23.4944 18.7488 23.4944 19.0304C23.4944 19.3376 23.6224 19.568 23.8784 19.7216C24.1344 19.8624 24.48 19.9712 24.9152 20.048L25.4528 20.144C26.1696 20.272 26.816 20.4448 27.392 20.6624C27.9808 20.8672 28.4416 21.168 28.7744 21.5648C29.12 21.9488 29.2928 22.4736 29.2928 23.1392C29.2928 24.1376 28.928 24.912 28.1984 25.4624C27.4816 26 26.5152 26.2688 25.2992 26.2688Z'

const MARK_H =
  'M30.6447 26V12.56H33.0639V17.648H33.4095C33.5119 17.4432 33.672 17.2384 33.8896 17.0336C34.1072 16.8288 34.3951 16.6624 34.7535 16.5344C35.1248 16.3936 35.592 16.3232 36.1552 16.3232C36.8976 16.3232 37.544 16.496 38.0944 16.8416C38.6576 17.1744 39.0928 17.6416 39.4 18.2432C39.7071 18.832 39.8608 19.5232 39.8608 20.3168V26H37.4415V20.5088C37.4415 19.792 37.2624 19.2544 36.9039 18.896C36.5583 18.5376 36.0591 18.3584 35.4064 18.3584C34.6639 18.3584 34.088 18.608 33.6784 19.1072C33.2688 19.5936 33.0639 20.2784 33.0639 21.1616V26H30.6447Z'

function LogoMark() {
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" fill="none" role="img" aria-label="Shadcn Space">
      <circle cx="20" cy="20" r="20" className="fill-primary" />
      <path d={MARK_S} className="fill-background" />
      <path d={MARK_H} className="fill-background" />
    </svg>
  )
}

function CheckMark() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path
        d="M10 3L4.5 8.5L2 6"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function SocialButton({icon, label}: {icon: string; label: string}) {
  return (
    <Button type="button" variant="outline" className="w-full gap-2 px-4 py-0 lg:flex-1">
      <img src={icon} alt="" className="size-4 shrink-0" />
      {label}
    </Button>
  )
}

function Field({id, label, type, placeholder}: {id: string; label: string; type: string; placeholder: string}) {
  return (
    <div className="flex w-full flex-col items-start gap-1.5">
      <label htmlFor={id} className="w-full text-sm text-muted-foreground">
        {label}
      </label>
      <input
        id={id}
        name={id}
        type={type}
        placeholder={placeholder}
        className="h-9 w-full border bg-background px-3 py-2 text-sm leading-5 outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 rounded-md shadow-xs"
      />
    </div>
  )
}

function Login() {
  return (
    <main className="flex w-full flex-col items-start overflow-hidden">
      <div className="relative flex w-full flex-col items-center justify-center gap-8 bg-foreground px-4 py-8 lg:gap-12 lg:p-20">
        <img
          src="/login/backdrop.svg"
          alt=""
          className="pointer-events-none absolute inset-0 hidden size-full lg:block"
        />
        <div className="contents lg:relative lg:flex lg:w-full lg:items-center lg:justify-center lg:gap-6 lg:px-16">
          <div className="contents lg:flex lg:items-center lg:px-5">
            <form className="flex w-full flex-col items-start rounded-[12px] border bg-card px-6 py-8 shadow-xs lg:min-w-px lg:flex-1 lg:p-12">
              <div className="flex w-full flex-col items-start gap-6">
                <div className="flex w-full items-center justify-center">
                  <LogoMark />
                </div>
                <div className="flex w-full flex-col items-center justify-center gap-1 text-center">
                  <h1 className="w-full text-2xl font-medium tracking-[-1px] text-card-foreground">
                    Welcome to Shadcn Space
                  </h1>
                  <p className="w-full text-sm text-muted-foreground">Login to your account now</p>
                </div>
                <div className="flex w-full flex-col items-start gap-3 lg:flex-row">
                  <SocialButton icon="/login/google.svg" label="Sign in with Google" />
                  <SocialButton icon="/login/github.svg" label="Sign in with Github" />
                </div>
                <div className="flex w-full items-center gap-4">
                  <div className="h-px flex-1 bg-border" />
                  <span className="text-sm whitespace-nowrap text-muted-foreground">or sign in with</span>
                  <div className="h-px flex-1 bg-border" />
                </div>
                <div className="flex w-full flex-col items-start gap-4">
                  <Field id="email" label="Email*" type="email" placeholder="example@shadcnspace.com" />
                  <Field id="password" label="Password*" type="password" placeholder="Enter your password" />
                  <div className="flex w-full items-center justify-between">
                    <div className="flex items-start gap-3">
                      <div className="flex items-center pt-0.5">
                        <Checkbox.Root
                          id="remember"
                          defaultChecked
                          className="flex size-4 items-start overflow-hidden rounded-[4px] border border-primary bg-primary p-0.5 text-primary-foreground shadow-xs"
                        >
                          <Checkbox.Indicator className="flex">
                            <CheckMark />
                          </Checkbox.Indicator>
                        </Checkbox.Root>
                      </div>
                      <label htmlFor="remember" className="text-sm whitespace-nowrap text-primary">
                        Remember this device
                      </label>
                    </div>
                    <button type="button" className="text-sm font-medium whitespace-nowrap text-primary">
                      Forgot Password?
                    </button>
                  </div>
                </div>
                <div className="flex w-full flex-col items-start gap-4">
                  <Button type="submit" size="lg" className="w-full gap-2 px-5">
                    Sign in
                  </Button>
                  <div className="flex w-full items-center justify-center gap-1">
                    <span className="text-sm whitespace-nowrap text-muted-foreground">
                      Don&rsquo;t have an account?
                    </span>
                    <button type="button" className="text-sm font-medium whitespace-nowrap text-primary">
                      Create an account
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </div>
        </div>
      </div>
    </main>
  )
}
