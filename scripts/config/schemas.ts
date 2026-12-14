import { z } from 'zod';
import type { ZodError } from 'zod';

/**
 * Schema for an individual gadget's `definition.yaml` file.
 * Mirrors `.vscode/schemas/gadget-definition.json`.
 */
export const GadgetDefinitionSchema = z
    .object({
        ResourceLoader: z.boolean(),
        hidden: z.boolean(),
        default: z.boolean(),
        supportsUrlLoad: z.boolean().optional(),
        skins: z.array(z.string()).optional(),
        actions: z.array(z.string()).optional(),
        categories: z.array(z.string()).optional(),
        namespaces: z.array(z.number()).optional(),
        contentModels: z.array(z.string()).optional(),
        type: z.enum(['general', 'styles']),
        package: z.boolean().optional(),
        rights: z.array(z.string()),
        peers: z.array(z.string()).optional(),
        dependencies: z.array(z.string()),
        enable: z.boolean(),
        files: z
            .array(
                z
                    .string()
                    .min(1)
                    .refine(
                        file => !file.includes('/') && !file.includes('\\') && !file.includes('..'),
                        'file must be a plain filename without path traversal',
                    ),
            )
            .min(1, 'files must contain at least one entry'),
    })
    .strict();

/**
 * Schema for `src/gadgets/Gadgets-definition-list.yaml`.
 * Mirrors `.vscode/schemas/gadgets-definition-list.json`.
 */
export const GadgetListSchema = z.array(
    z
        .object({
            section: z.string().min(1),
            gadgets: z.array(z.string().min(1)).min(1),
        })
        .strict(),
);

/**
 * Schema for deployment environment variables.
 */
export const DeployEnvSchema = z.object({
    USERAGENT: z.string().min(1, 'USERAGENT is required'),
    PASSWORD: z.string().min(1, 'PASSWORD is required'),
});

export type GadgetDefinition = z.infer<typeof GadgetDefinitionSchema>;
export type GadgetList = z.infer<typeof GadgetListSchema>;
export type GadgetConfig = Omit<GadgetDefinition, 'enable' | 'files'>;
export type DeployEnv = z.infer<typeof DeployEnvSchema>;

export interface GadgetSetting {
    name: string;
    dirPath: string;
    config: GadgetConfig;
    enable: boolean;
    files: Array<string>;
}

export const formatZodError = (err: ZodError): string =>
    err.issues.map(issue => `${issue.path.join('.') || '<root>'}: ${issue.message}`).join('; ');
