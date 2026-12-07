import AppVersionFooter from '@/components/AppVersionFooter'
import DemoHideAmountsToggle from '@/components/DemoHideAmountsToggle'
import DevToastPreview from '@/components/DevToastPreview'
import HeroMathSettingsCard from '@/features/settings/HeroMathSettingsCard'
import AccountSettingsCard from '@/features/settings/AccountSettingsCard'
import BiometricSettingsCard from '@/features/settings/BiometricSettingsCard'
import PinSettingsCard from '@/features/settings/PinSettingsCard'
import YourDataSettingsCard from '@/features/settings/YourDataSettingsCard'
import { SETTINGS_PAGE_TITLE } from '@/lib/brand'
import { IS_DEMO } from '@/lib/demoMode'

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-xl font-semibold">{SETTINGS_PAGE_TITLE}</h1>
      </header>

      <DevToastPreview />

      <DemoHideAmountsToggle />

      <HeroMathSettingsCard />

      <AccountSettingsCard />

      {/* A demo never signs back in, so device sign-in settings don't apply. */}
      {IS_DEMO ? null : (
        <>
          <PinSettingsCard />

          <BiometricSettingsCard />
        </>
      )}

      <YourDataSettingsCard />

      <AppVersionFooter />
    </div>
  )
}
