import { z, type ZodError } from 'zod';

/**
 * Schema for an individual gadget's `definition.json` file.
 * Mirrors `.vscode/schemas/gadget-definition.json`.
 */
export const GadgetDefinitionSchema = z
    .object({
        ResourceLoader: z.boolean().default(true),
        hidden: z.boolean().default(false),
        default: z.boolean().default(false),
        supportsUrlLoad: z.boolean().optional(),
        skins: z.array(z.string()).optional(),
        actions: z.array(z.string()).optional(),
        categories: z.array(z.string()).optional(),
        namespaces: z.array(z.number()).optional(),
        contentModels: z.array(z.string()).optional(),
        type: z.enum(['general', 'styles']).default('general'),
        package: z.boolean().optional(),
        rights: z.array(z.string()).default([]),
        peers: z.array(z.string()).optional(),
        dependencies: z.array(z.string()).default([]),
        enable: z.boolean().default(true),
        entryOrder: z.enum(['style-first', 'script-first']).optional(),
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
            .min(1, 'files must contain at least one entry')
            .optional(),
    })
    .strict()
    .refine(({ files, entryOrder }) => files === undefined || entryOrder === undefined, {
        path: ['entryOrder'],
        message: 'entryOrder cannot be used with an explicit files list',
    });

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
export type GadgetConfig = Omit<GadgetDefinition, 'enable' | 'files' | 'entryOrder'>;
export type DeployEnv = z.infer<typeof DeployEnvSchema>;

export interface GadgetSetting {
    name: string;
    dirPath: string;
    config: GadgetConfig;
    enable: boolean;
    files: string[];
}

export const formatZodError = (err: ZodError): string =>
    err.issues.map(issue => `${issue.path.join('.') || '<root>'}: ${issue.message}`).join('; ');
