import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | string[] | undefined>;
    }>();

    const expected = this.config.get<string>('ADMIN_TOKEN', '');
    const given = request.headers['x-admin-token'];

    if (!expected || typeof given !== 'string' || given !== expected) {
      throw new UnauthorizedException('admin token is missing or invalid');
    }
    return true;
  }
}
