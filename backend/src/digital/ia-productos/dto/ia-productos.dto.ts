import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, MaxLength, Min, Max } from 'class-validator';

export const POSICIONES_LOGO = [
  'auto',
  'arriba-derecha',
  'arriba-izquierda',
  'abajo-derecha',
  'abajo-izquierda',
] as const;

export type PosicionLogoDto = (typeof POSICIONES_LOGO)[number];

const toOptionalBoolean = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  const str = String(value).trim().toLowerCase();
  if (str === 'true' || str === '1') return true;
  if (str === 'false' || str === '0') return false;
  return value;
};

export class CrearProductoIaDto {
  @Type(() => Number)
  @IsNumber({}, { message: 'El precio debe ser un número' })
  @Min(1, { message: 'El precio debe ser mayor a 0' })
  precio: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notas?: string;

  @IsOptional()
  @Transform(toOptionalBoolean)
  @IsBoolean()
  incluirLogo?: boolean;

  @IsOptional()
  @IsIn(POSICIONES_LOGO)
  posicionLogo?: PosicionLogoDto;
}

export class RegenerarImagenIaDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2)
  indice: number;

  @IsIn(['ia', 'original'])
  modo: 'ia' | 'original';

  @IsOptional()
  @IsString()
  @MaxLength(300)
  instruccion?: string;

  @IsOptional()
  @Transform(toOptionalBoolean)
  @IsBoolean()
  incluirLogo?: boolean;

  @IsOptional()
  @IsIn(POSICIONES_LOGO)
  posicionLogo?: PosicionLogoDto;
}

export class ActualizarBorradorIaDto {
  @IsOptional()
  @IsString()
  @MaxLength(70)
  nombre?: string;

  @IsOptional()
  @IsString()
  @MaxLength(130)
  descripcion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  descripcionWeb?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  precio?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  categoriaId?: number;
}

export class ProcesarImagenEstudioDto {
  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsOptional()
  @Transform(toOptionalBoolean)
  @IsBoolean()
  incluirLogo?: boolean;

  @IsOptional()
  @IsIn(POSICIONES_LOGO)
  posicionLogo?: PosicionLogoDto;
}

export class AplicarLogoImagenDto {
  @IsString()
  imageUrl: string;

  @IsOptional()
  @IsIn(POSICIONES_LOGO)
  posicionLogo?: PosicionLogoDto;
}

export class GenerarInfoPublicacionDto {
  @IsOptional()
  @IsString()
  imageUrl?: string;
}

export class RegistrarCompartidoDto {
  @IsIn(['whatsapp', 'instagram', 'tiktok', 'marketplace'])
  red: 'whatsapp' | 'instagram' | 'tiktok' | 'marketplace';
}

