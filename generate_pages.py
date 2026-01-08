#!/usr/bin/env python3
import os
from pathlib import Path

def create_page(dir_name, header, page_title):
    """Create a stub code.html page with navigation"""
    html_content = f'''<!DOCTYPE html>
<html class="dark" lang="en">
<head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>{header} - AI Builder</title>
    <link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@300..700&family=Noto+Sans:wght@300..700&display=swap" rel="stylesheet" />
    <link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap" rel="stylesheet" />
    <script src="https://cdn.tailwindcss.com?plugins=forms,container-queries"></script>
    <script id="tailwind-config">
        tailwind.config = {{
            darkMode: "class",
            theme: {{
                extend: {{
                    colors: {{
                        "primary": "#135bec",
                        "accent-teal": "#0d9488",
                        "accent-amber": "#f59e0b",
                        "background-light": "#f6f6f8",
                        "background-dark": "#111722",
                        "surface-dark": "#232f48",
                    }},
                    fontFamily: {{
                        "display": ["Space Grotesk", "sans-serif"],
                        "body": ["Noto Sans", "sans-serif"],
                    }},
                }},
            }},
        }}
    </script>
</head>
<body class="bg-background-light dark:bg-background-dark min-h-screen flex flex-col font-display text-slate-900 dark:text-white">
<!-- Header -->
<header class="sticky top-0 z-50 flex items-center justify-between border-b border-slate-200 dark:border-[#232f48] bg-white dark:bg-[#111722] px-6 py-4 shadow-sm">
    <div class="flex items-center gap-4">
        <a href="/project_dashboard/code.html" class="flex items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity">
            <span class="material-symbols-outlined text-2xl text-primary">arrow_back</span>
            <h1 class="text-xl font-bold">{header}</h1>
        </a>
    </div>
    <div class="flex items-center gap-3">
        <a href="/notifications_center/code.html" class="relative p-2 text-slate-500 dark:text-[#92a4c9] hover:text-white transition-colors">
            <span class="material-symbols-outlined">notifications</span>
        </a>
        <a href="/global_user_settings_1/code.html" class="p-2 text-slate-500 dark:text-[#92a4c9] hover:text-white transition-colors">
            <span class="material-symbols-outlined">settings</span>
        </a>
        <a href="/community_user_profile_1/code.html" class="p-2 text-slate-500 dark:text-[#92a4c9] hover:text-white transition-colors">
            <span class="material-symbols-outlined">account_circle</span>
        </a>
    </div>
</header>

<main class="flex-1 flex flex-col max-w-5xl mx-auto w-full p-6 gap-6">
    <div class="flex flex-col gap-2">
        <h2 class="text-3xl font-bold text-slate-900 dark:text-white">{page_title}</h2>
        <p class="text-slate-600 dark:text-[#92a4c9]">Page content coming soon. This integration connects to the main AI Builder ecosystem.</p>
    </div>

    <!-- Placeholder Content Grid -->
    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div class="p-6 rounded-lg bg-white dark:bg-[#232f48] border border-slate-200 dark:border-[#334155] flex flex-col gap-3">
            <div class="size-10 rounded-lg bg-primary/20 flex items-center justify-center text-primary">
                <span class="material-symbols-outlined">featured_play_list</span>
            </div>
            <h3 class="font-semibold text-slate-900 dark:text-white">Feature 1</h3>
            <p class="text-sm text-slate-600 dark:text-[#92a4c9]">Description of key feature</p>
        </div>

        <div class="p-6 rounded-lg bg-white dark:bg-[#232f48] border border-slate-200 dark:border-[#334155] flex flex-col gap-3">
            <div class="size-10 rounded-lg bg-accent-teal/20 flex items-center justify-center text-accent-teal">
                <span class="material-symbols-outlined">build</span>
            </div>
            <h3 class="font-semibold text-slate-900 dark:text-white">Feature 2</h3>
            <p class="text-sm text-slate-600 dark:text-[#92a4c9]">Description of key feature</p>
        </div>

        <div class="p-6 rounded-lg bg-white dark:bg-[#232f48] border border-slate-200 dark:border-[#334155] flex flex-col gap-3">
            <div class="size-10 rounded-lg bg-accent-amber/20 flex items-center justify-center text-accent-amber">
                <span class="material-symbols-outlined">analytics</span>
            </div>
            <h3 class="font-semibold text-slate-900 dark:text-white">Feature 3</h3>
            <p class="text-sm text-slate-600 dark:text-[#92a4c9]">Description of key feature</p>
        </div>
    </div>

    <!-- Navigation Links -->
    <div class="mt-8 p-6 rounded-lg bg-gradient-to-br from-slate-100/50 to-slate-100/20 dark:from-[#232f48]/50 dark:to-[#334155]/20 border border-slate-200/50 dark:border-[#334155]/50">
        <h3 class="font-semibold text-slate-900 dark:text-white mb-4">Related Pages</h3>
        <div class="grid grid-cols-2 md:grid-cols-3 gap-3">
            <a href="/project_dashboard/code.html" class="px-3 py-2 rounded text-sm font-medium text-primary hover:bg-primary/10 transition-colors">Dashboard</a>
            <a href="/app_generation_canvas_1/code.html" class="px-3 py-2 rounded text-sm font-medium text-primary hover:bg-primary/10 transition-colors">Canvas</a>
            <a href="/notifications_center/code.html" class="px-3 py-2 rounded text-sm font-medium text-primary hover:bg-primary/10 transition-colors">Notifications</a>
            <a href="/team_collaboration_pro/code.html" class="px-3 py-2 rounded text-sm font-medium text-primary hover:bg-primary/10 transition-colors">Team</a>
            <a href="/marketplace_pro/code.html" class="px-3 py-2 rounded text-sm font-medium text-primary hover:bg-primary/10 transition-colors">Marketplace</a>
            <a href="/help_&_support_/_faq/code.html" class="px-3 py-2 rounded text-sm font-medium text-primary hover:bg-primary/10 transition-colors">Help</a>
        </div>
    </div>
</main>
</body>
</html>'''
    return html_content

# Map of page directory to titles
page_titles = {
    'app_generation_canvas_1': ('Canvas', 'AI Generation Canvas'),
    'app_generation_canvas_2': ('Canvas Alt', 'Alternative Generation View'),
    'app_generation_canvas_3': ('Canvas Pro', 'Advanced Canvas Interface'),
    'billing_&_subscription_management': ('Billing', 'Subscription & Billing'),
    'code_refactor_&_deploy': ('Refactor & Deploy', 'Code Refactoring & Deployment'),
    'community_user_profile_1': ('Profile', 'User Community Profile'),
    'community_user_profile_2': ('Profile', 'Extended Profile View'),
    'deployment_&_scaling_pipeline_1': ('Deployment', 'Deployment Pipeline'),
    'deployment_&_scaling_pipeline_2': ('Scaling', 'Scaling Configuration'),
    'ecosystem_admin_panel': ('Admin', 'Ecosystem Administration'),
    'generated_app_preview_(web)_1': ('Preview', 'Web App Preview'),
    'generated_app_preview_(web)_2': ('Preview', 'Mobile Preview'),
    'global_user_settings_1': ('Settings', 'User Settings'),
    'global_user_settings_2': ('Settings Pro', 'Advanced Settings'),
    'help_&_support_': ('Help', 'Help & Support'),
    'help_&_support_/_faq': ('FAQ', 'Frequently Asked Questions'),
    'integrations_&_extensions_1': ('Integrations', 'Third-Party Integrations'),
    'integrations_&_extensions_2': ('Extensions', 'Browser Extensions'),
    'marketplace_&_community_hub_1': ('Community', 'Community Hub'),
    'marketplace_&_community_hub_2': ('Marketplace', 'Community Marketplace'),
    'marketplace_pro': ('Marketplace Pro', 'Premium Marketplace'),
    'notifications_center': ('Notifications', 'Notifications Center'),
    'onboarding_tour': ('Onboarding', 'Getting Started Tour'),
    'project_dashboard': ('Dashboard', 'Project Dashboard'),
    'prompt_optimizer_dashboard_1': ('Prompt Optimizer', 'Optimize Your Prompts'),
    'prompt_optimizer_dashboard_2': ('Prompt Analytics', 'Prompt Performance'),
    'security_audit_': ('Security', 'Security & Compliance'),
    'security_audit_/_compliance_dashboard': ('Compliance', 'Compliance Dashboard'),
    'sign_in': ('Sign In', 'Sign In'),
    'sign_up': ('Sign Up', 'Create Account'),
    'team_collaboration_management': ('Team Mgmt', 'Team Collaboration'),
    'team_collaboration_pro': ('Team Pro', 'Team Collaboration Pro'),
    'testing_&_iteration_suite_1': ('Testing', 'Test Suite'),
    'testing_&_iteration_suite_2': ('QA', 'Quality Assurance'),
    'testing_&_iteration_suite_3': ('Iteration', 'Iteration Management'),
    'welcome_&_onboarding_1': ('Welcome', 'Welcome'),
    'welcome_&_onboarding_2': ('Welcome', 'AI Builder Welcome'),
}

# Create missing pages
base_dir = Path('/workspaces/AIBuilder')
created_count = 0

for dir_name in sorted(base_dir.iterdir()):
    if not dir_name.is_dir():
        continue
    if dir_name.name.startswith('.'):
        continue
    
    code_file = dir_name / 'code.html'
    if not code_file.exists():
        dir_key = dir_name.name
        if dir_key in page_titles:
            header, page = page_titles[dir_key]
            content = create_page(dir_key, header, page)
            code_file.write_text(content)
            print(f"✓ Created {dir_name.name}/code.html")
            created_count += 1

print(f"\n✓ Total pages created: {created_count}")
