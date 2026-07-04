import { Module } from '@nestjs/common';
import { OnboardingModule } from './modules/onboarding/onboarding.module';

@Module({
  imports: [OnboardingModule],
})
export class AppModule {}
