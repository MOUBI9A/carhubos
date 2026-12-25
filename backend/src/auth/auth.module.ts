import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { TwoStepService } from './two-step.service';
import { AuthController } from './auth.controller';
import { UsersModule } from '../users/users.module';
import { VaultModule } from '../vault/vault.module';
import { JwtModule } from '@nestjs/jwt';

const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret) {
  throw new Error(
    'JWT_SECRET environment variable is not set. Refusing to start with a default secret.',
  );
}

@Module({
  imports: [
    UsersModule,
    VaultModule,
    JwtModule.register({
      global: true,
      secret: jwtSecret,
      signOptions: { expiresIn: '7d' },
    }),
  ],
  providers: [AuthService, TwoStepService],
  controllers: [AuthController],
  exports: [AuthService],
})
export class AuthModule {}
