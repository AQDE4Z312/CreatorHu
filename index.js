const {
    Client,
    GatewayIntentBits,
    Partials,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    EmbedBuilder,
    StringSelectMenuBuilder,
    PermissionsBitField,
    REST,
    Routes,
    SlashCommandBuilder,
    ChannelType
} = require('discord.js');

const { token, clientId, guildId } = require('./config.json');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.DirectMessages,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent
    ],
    partials: [Partials.Channel, Partials.Message, Partials.User]
});

// ────────────────────────────────────────────────
// CONFIG
// ────────────────────────────────────────────────
const STAFF_PERMISSION = PermissionsBitField.Flags.ManageRoles;
const STAFF_ROLE_ID = '1470898545513992334';
const TICKET_CATEGORY_ID = '1474847296796758280';

const BOT_OWNER_ID = '1472927079635882089';

const COLORS = {
    info:    '#2b2d31',
    success: '#43b581',
    error:   '#f04747',
    warning: '#faa61a',
    hire:    '#00d4ff'
};

// Review channels
const REVIEW_CHANNELS = {
    apply:           '1470854255928807425',
    'apply-for-job': '1470880746276388967',
    hiring:          '1470903584643354686'
};

const REVIEW_REVIEW_CHANNEL_ID = '1475147426645151785';

// Public channels
const PUBLIC_GIGS = {
    programmer:   '1470761704672592063',
    scripter:     '1470759473227366411',
    builder:      '1470762247042240584',
    modeler:      '1470761547352510484',
    animator:     '1470761608937472115',
    graphics:     '1470761153335656540',
    clothing:     '1470761752177148076',
    interface:    '1470761784200663192',
    vfx:          '1470761865981460533',
    'video-editor': '1470761900433211471'
};

const PUBLIC_HIRING = {
    programmer:   '1470762400780255458',
    scripter:     '1470762212581834783',
    builder:      '1470762247042240584',
    modeler:      '1470762332585066765',
    animator:     '1470762363241369651',
    graphics:     '1470762293653536829',
    clothing:     '1470762429704179794',
    interface:    '1470762454945628361',
    vfx:          '1470762529713033228',
    'video-editor': '1470762563464728739'
};

const roleOptions = [
    { label: 'Programmer',    value: 'programmer',    description: 'Systems and Bot Development' },
    { label: 'Scripter',      value: 'scripter',      description: 'Game Logic and Luau' },
    { label: 'Builder',       value: 'builder',       description: 'Map and Environmental Design' },
    { label: 'Modeler',       value: 'modeler',       description: '3D Assets and Mesh design' },
    { label: 'Animator',      value: 'animator',      description: 'Character and Object motion' },
    { label: 'Graphics',      value: 'graphics',      description: 'GFX and UI Art' },
    { label: 'Clothing',      value: 'clothing',      description: 'Apparel and Textures' },
    { label: 'Interface',     value: 'interface',     description: 'UI/UX Design' },
    { label: 'VFX',           value: 'vfx',           description: 'Visual Effects' },
    { label: 'Video Editor',  value: 'video-editor',  description: 'Trailers and Content Editing' }
];

// ────────────────────────────────────────────────
// STORAGE
// ────────────────────────────────────────────────
const creatorReviews  = new Map();          // creatorId → [{reviewId, reviewerId, stars, message, timestamp}]
const employerReviews = new Map();          // employerId → same structure

const userRatedCreators  = new Map();       // creatorId → Set<reviewerId>
const userRatedEmployers = new Map();       // employerId → Set<reviewerId>

let reviewCounter = 0;

// ────────────────────────────────────────────────
// READY + COMMANDS
// ────────────────────────────────────────────────
client.once('ready', async () => {
    console.log(`[READY] Logged in as ${client.user.tag} • ${new Date().toUTCString()}`);

    const commands = [
        new SlashCommandBuilder()
            .setName('rating')
            .setDescription('Show rating and reviews of a user')
            .addUserOption(opt => opt.setName('user').setDescription('User').setRequired(true)),
        new SlashCommandBuilder().setName('apply').setDescription('Apply to offer your services'),
        new SlashCommandBuilder().setName('apply-for-job').setDescription('Apply for a job (Requires role)'),
        new SlashCommandBuilder().setName('hiring').setDescription('Post a hiring request')
    ].map(c => c.toJSON());

    const rest = new REST({ version: '10' }).setToken(token);

    try {
        await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: commands });
        console.log('[COMMANDS] Registered (guild-specific)');
    } catch (err) {
        console.error('[COMMANDS] Registration failed:', err);
    }
});

// ────────────────────────────────────────────────
// HELPERS
// ────────────────────────────────────────────────
function calculateRating(reviewsArray) {
    if (!reviewsArray || reviewsArray.length === 0) return { avg: '—', count: 0 };
    const sum = reviewsArray.reduce((s, r) => s + r.stars, 0);
    return { avg: (sum / reviewsArray.length).toFixed(1), count: reviewsArray.length };
}

// ────────────────────────────────────────────────
// INTERACTIONS
// ────────────────────────────────────────────────
client.on('interactionCreate', async interaction => {
    if (!interaction.isChatInputCommand() && 
        !interaction.isStringSelectMenu() && 
        !interaction.isModalSubmit() && 
        !interaction.isButton()) return;

    try {
        // ── /rating ───────────────────────────────────────────────────────────
        if (interaction.isChatInputCommand() && interaction.commandName === 'rating') {
            const target = interaction.options.getUser('user');
            if (!target) return interaction.reply({ content: 'No user selected.', ephemeral: true });

            const cReviews = creatorReviews.get(target.id)  || [];
            const eReviews = employerReviews.get(target.id) || [];

            const c = calculateRating(cReviews);
            const e = calculateRating(eReviews);

            const embed = new EmbedBuilder()
                .setColor(COLORS.info)
                .setAuthor({ name: target.tag, iconURL: target.displayAvatarURL() })
                .setTitle(`${target.username}'s Ratings`)
                .addFields(
                    { name: 'As Creator',  value: `★ **${c.avg}**  (${c.count} review${c.count === 1 ? '' : 's'})`, inline: true },
                    { name: 'As Employer', value: `★ **${e.avg}**  (${e.count} review${e.count === 1 ? '' : 's'})`, inline: true }
                )
                .setTimestamp();

            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId(`show_creator_reviews_${target.id}`)
                    .setLabel('Creator Reviews')
                    .setStyle(ButtonStyle.Primary)
                    .setDisabled(c.count === 0),
                new ButtonBuilder()
                    .setCustomId(`show_employer_reviews_${target.id}`)
                    .setLabel('Employer Reviews')
                    .setStyle(ButtonStyle.Primary)
                    .setDisabled(e.count === 0)
            );

            return interaction.reply({ embeds: [embed], components: [row], ephemeral: true });
        }

        // ── Show creator / employer reviews ────────────────────────────────
        if (interaction.isButton() && (interaction.customId.startsWith('show_creator_reviews_') || interaction.customId.startsWith('show_employer_reviews_'))) {
            const [, , type, targetId] = interaction.customId.split('_');
            const isCreator = type === 'creator';
            const reviews = isCreator 
                ? creatorReviews.get(targetId) || []
                : employerReviews.get(targetId) || [];

            if (reviews.length === 0) return interaction.reply({ content: 'No reviews yet.', ephemeral: true });

            const embed = new EmbedBuilder()
                .setColor(COLORS.info)
                .setTitle(`${isCreator ? 'Creator' : 'Employer'} Reviews for <@${targetId}>`)
                .setTimestamp();

            reviews.forEach((r, i) => {
                const stars = '★'.repeat(r.stars) + '☆'.repeat(5 - r.stars);
                embed.addFields({
                    name: `Review #${i+1}  —  ${stars}`,
                    value: `${r.message}\n\nBy <@${r.reviewerId}> • <t:${Math.floor(r.timestamp / 1000)}:R>`,
                    inline: false
                });
            });

            return interaction.reply({ embeds: [embed], ephemeral: true });
        }

        // ── Rate Creator ─────────────────────────────────────────────────────
        if (interaction.isButton() && interaction.customId === 'rate_creator') {
            const footer = interaction.message.embeds?.[0]?.footer?.text || '';
            const match = footer.match(/UserID:(\d+)/);
            const targetId = match ? match[1] : null;

            if (!targetId) return interaction.reply({ content: 'Cannot find user ID.', ephemeral: true });
            if (targetId === interaction.user.id) return interaction.reply({ content: 'You cannot rate yourself.', ephemeral: true });

            const rated = userRatedCreators.get(targetId) || new Set();
            if (rated.has(interaction.user.id)) {
                return interaction.reply({ content: 'You already rated this creator.', ephemeral: true });
            }

            const modal = new ModalBuilder()
                .setCustomId(`rate_creator_modal_${targetId}`)
                .setTitle('Rate this Creator');

            modal.addComponents(
                new ActionRowBuilder().addComponents(
                    new TextInputBuilder().setCustomId('stars').setLabel('Stars (1–5)').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(1)
                ),
                new ActionRowBuilder().addComponents(
                    new TextInputBuilder().setCustomId('message').setLabel('Review message').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1000)
                )
            );

            return interaction.showModal(modal);
        }

        // ── Rate Employer ────────────────────────────────────────────────────
        if (interaction.isButton() && interaction.customId === 'rate_employer') {
            const footer = interaction.message.embeds?.[0]?.footer?.text || '';
            const match = footer.match(/UserID:(\d+)/);
            const targetId = match ? match[1] : null;

            if (!targetId) return interaction.reply({ content: 'Cannot find user ID.', ephemeral: true });
            if (targetId === interaction.user.id) return interaction.reply({ content: 'You cannot rate yourself.', ephemeral: true });

            const rated = userRatedEmployers.get(targetId) || new Set();
            if (rated.has(interaction.user.id)) {
                return interaction.reply({ content: 'You already rated this employer.', ephemeral: true });
            }

            const modal = new ModalBuilder()
                .setCustomId(`rate_employer_modal_${targetId}`)
                .setTitle('Rate this Employer');

            modal.addComponents(
                new ActionRowBuilder().addComponents(
                    new TextInputBuilder().setCustomId('stars').setLabel('Stars (1–5)').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(1)
                ),
                new ActionRowBuilder().addComponents(
                    new TextInputBuilder().setCustomId('message').setLabel('Review message').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1000)
                )
            );

            return interaction.showModal(modal);
        }

        // ── Submit creator rating ────────────────────────────────────────────
        if (interaction.isModalSubmit() && interaction.customId.startsWith('rate_creator_modal_')) {
            await interaction.deferReply({ ephemeral: true });
            const targetId = interaction.customId.split('_')[3];
            const stars = parseInt(interaction.fields.getTextInputValue('stars'));
            const message = interaction.fields.getTextInputValue('message').trim();

            if (isNaN(stars) || stars < 1 || stars > 5) return interaction.editReply({ content: 'Stars must be 1–5.' });
            if (message.length < 5) return interaction.editReply({ content: 'Message too short (min 5 chars).' });

            let set = userRatedCreators.get(targetId);
            if (!set) { set = new Set(); userRatedCreators.set(targetId, set); }
            if (set.has(interaction.user.id)) return interaction.editReply({ content: 'You already rated this creator.' });
            set.add(interaction.user.id);

            if (!creatorReviews.has(targetId)) creatorReviews.set(targetId, []);
            creatorReviews.get(targetId).push({
                reviewId: ++reviewCounter,
                reviewerId: interaction.user.id,
                stars,
                message,
                timestamp: Date.now()
            });

            await interaction.editReply({ content: `Thank you! You rated **${stars}/5**` });
        }

        // ── Submit employer rating ───────────────────────────────────────────
        if (interaction.isModalSubmit() && interaction.customId.startsWith('rate_employer_modal_')) {
            await interaction.deferReply({ ephemeral: true });
            const targetId = interaction.customId.split('_')[3];
            const stars = parseInt(interaction.fields.getTextInputValue('stars'));
            const message = interaction.fields.getTextInputValue('message').trim();

            if (isNaN(stars) || stars < 1 || stars > 5) return interaction.editReply({ content: 'Stars must be 1–5.' });
            if (message.length < 5) return interaction.editReply({ content: 'Message too short (min 5 chars).' });

            let set = userRatedEmployers.get(targetId);
            if (!set) { set = new Set(); userRatedEmployers.set(targetId, set); }
            if (set.has(interaction.user.id)) return interaction.editReply({ content: 'You already rated this employer.' });
            set.add(interaction.user.id);

            if (!employerReviews.has(targetId)) employerReviews.set(targetId, []);
            employerReviews.get(targetId).push({
                reviewId: ++reviewCounter,
                reviewerId: interaction.user.id,
                stars,
                message,
                timestamp: Date.now()
            });

            await interaction.editReply({ content: `Thank you! You rated **${stars}/5**` });
        }

        // ── Approve / Decline ────────────────────────────────────────────────
        if (interaction.isButton() && (interaction.customId.startsWith('approve_') || interaction.customId.startsWith('deny_'))) {
            const parts = interaction.customId.split('_');
            const action = parts[0];
            const type   = parts[1];
            const role   = parts[2];
            const uid    = parts[3];

            if (!interaction.member.permissions.has(STAFF_PERMISSION)) {
                return interaction.reply({ content: 'Only staff can do this.', ephemeral: true });
            }

            const target = await interaction.guild.members.fetch(uid).catch(() => null);
            const dmEmbed = new EmbedBuilder()
                .setAuthor({ name: interaction.guild.name, iconURL: interaction.guild.iconURL({ dynamic: true }) })
                .setTimestamp();

            if (action === 'approve') {
                dmEmbed.setTitle("Approved").setColor(COLORS.success)
                    .setDescription(`Your **${role}** ${type.replace('-',' ')} has been approved.`);

                if (type === 'apply' && target) {
                    const r = interaction.guild.roles.cache.find(r => r.name.toLowerCase() === role.toLowerCase());
                    if (r) await target.roles.add(r).catch(console.error);
                }

                if ((type === 'apply-for-job' || type === 'hiring') && target) {
                    const chanId = type === 'apply-for-job' ? PUBLIC_GIGS[role] : PUBLIC_HIRING[role];
                    const chan = await client.channels.fetch(chanId).catch(() => null);
                    if (chan) {
                        const orig = interaction.message.embeds[0];
                        const pubEmbed = EmbedBuilder.from(orig).setColor(type === 'hiring' ? COLORS.hire : COLORS.success);

                        const components = [];

                        if (type === 'apply-for-job') {
                            pubEmbed.setTitle(`${role.charAt(0).toUpperCase() + role.slice(1)} Gig`)
                                .setDescription("Verified creator available for hire");

                            components.push(
                                new ButtonBuilder().setCustomId(`dm_creator_${uid}`).setLabel('Contact').setEmoji('✉️').setStyle(ButtonStyle.Primary),
                                new ButtonBuilder().setCustomId('rate_creator').setLabel('Rate Creator').setEmoji('⭐').setStyle(ButtonStyle.Primary)
                            );
                        } else {
                            pubEmbed.setTitle(`Hiring: ${role}`)
                                .setDescription("Verified job offer – contact now!");

                            components.push(
                                new ButtonBuilder().setCustomId(`dm_employer_${uid}`).setLabel('Contact / Ticket').setEmoji('✉️').setStyle(ButtonStyle.Primary),
                                new ButtonBuilder().setCustomId('rate_employer').setLabel('Rate Employer').setEmoji('⭐').setStyle(ButtonStyle.Secondary)
                            );
                        }

                        await chan.send({
                            content: `${type === 'apply-for-job' ? 'New gig' : 'New job offer'} — <@${uid}>`,
                            embeds: [pubEmbed],
                            components: [new ActionRowBuilder().addComponents(...components)]
                        });
                    }
                }

            } else {
                dmEmbed.setTitle("Declined").setColor(COLORS.error)
                    .setDescription(`Your **${role}** ${type.replace('-',' ')} was declined.`);
            }

            if (target) await target.send({ embeds: [dmEmbed] }).catch(() => {});

            await interaction.update({
                content: `Decision: ${action === 'approve' ? 'Approved' : 'Declined'} by ${interaction.user.tag}`,
                components: [],
                embeds: [EmbedBuilder.from(interaction.message.embeds[0]).setColor(action === 'approve' ? COLORS.success : COLORS.error)]
            });
        }

        // ── Create ticket (creator ←→ client) ───────────────────────────────
        if (interaction.isButton() && (interaction.customId.startsWith('dm_creator_') || interaction.customId.startsWith('dm_employer_'))) {
            await interaction.deferReply({ ephemeral: true });

            const parts = interaction.customId.split('_');
            const mode = parts[1]; // creator or employer
            const targetId = parts[2];

            const target = await interaction.guild.members.fetch(targetId).catch(() => null);
            if (!target) return interaction.editReply({ content: 'User not found.' });
            if (target.id === interaction.user.id) return interaction.editReply({ content: 'Cannot create ticket with yourself.' });

            const topic = `Ticket ${interaction.user.id}-${targetId}`;
            let existing = interaction.guild.channels.cache.find(c => c.topic?.includes(topic));
            if (existing) return interaction.editReply({ content: `Ticket already exists: ${existing}` });

            const name = `ticket-${interaction.user.username.slice(0,10).toLowerCase()}-${target.user.username.slice(0,10).toLowerCase()}`.replace(/[^a-z0-9-]/g,'');

            const overwrites = [
                { id: interaction.guild.roles.everyone.id, deny: [PermissionsBitField.Flags.ViewChannel] },
                { id: interaction.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] },
                { id: targetId, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] },
                { id: client.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ManageChannels] }
            ];

            if (STAFF_ROLE_ID) {
                overwrites.push({
                    id: STAFF_ROLE_ID,
                    allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory]
                });
            }

            const channel = await interaction.guild.channels.create({
                name,
                type: ChannelType.GuildText,
                parent: TICKET_CATEGORY_ID || null,
                topic,
                permissionOverwrites: overwrites
            });

            const embed = new EmbedBuilder()
                .setColor(COLORS.hire)
                .setTitle('Support Ticket')
                .setDescription(`**Client:** <@${interaction.user.id}>\n**${mode === 'creator' ? 'Creator' : 'Employer'}:** <@${targetId}>`)
                .setTimestamp();

            const close = new ButtonBuilder()
                .setCustomId(`close_ticket_${channel.id}`)
                .setLabel('Close Ticket')
                .setStyle(ButtonStyle.Danger);

            await channel.send({
                content: `<@${interaction.user.id}> <@${targetId}>`,
                embeds: [embed],
                components: [new ActionRowBuilder().addComponents(close)]
            });

            await interaction.editReply({ content: `Ticket created: ${channel}` });
        }

        if (interaction.isButton() && interaction.customId.startsWith('close_ticket_')) {
            await interaction.reply({ content: 'Closing ticket in 5 seconds...', ephemeral: true });
            setTimeout(() => interaction.channel.delete().catch(() => {}), 5000);
        }

        // ── Apply / Apply-for-job / Hiring selector ──────────────────────────
        if (interaction.isChatInputCommand() && ['apply', 'apply-for-job', 'hiring'].includes(interaction.commandName)) {
            const cmd = interaction.commandName;
            const title = cmd === 'hiring' ? 'Post a Job Offer' : cmd === 'apply' ? 'Offer Your Services' : 'Apply for a Job';

            const embed = new EmbedBuilder()
                .setTitle(title)
                .setDescription("Choose category")
                .setColor(COLORS.info);

            const menu = new StringSelectMenuBuilder()
                .setCustomId(`${cmd}_select`)
                .setPlaceholder('Select role...')
                .addOptions(roleOptions);

            return interaction.reply({
                embeds: [embed],
                components: [new ActionRowBuilder().addComponents(menu)],
                ephemeral: true
            });
        }

        // ── Select menu → Modal ──────────────────────────────────────────────
        if (interaction.isStringSelectMenu()) {
            const [cmd] = interaction.customId.split('_');
            const role = interaction.values[0];

            if (cmd === 'apply-for-job') {
                const hasRole = interaction.member.roles.cache.some(r => r.name.toLowerCase() === role.toLowerCase());
                if (!hasRole) {
                    return interaction.reply({
                        content: `You need the **${role}** role to post in this category.`,
                        ephemeral: true
                    });
                }
            }

            const modal = new ModalBuilder()
                .setCustomId(`modal_${cmd}_${role}`)
                .setTitle(`${role.charAt(0).toUpperCase() + role.slice(1)} — ${cmd === 'hiring' ? 'Job Offer' : cmd === 'apply' ? 'Gig' : 'Application'}`);

            if (cmd === 'hiring') {
                modal.addComponents(
                    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('title').setLabel('Project / Job Title').setStyle(TextInputStyle.Short).setRequired(true)),
                    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('payment').setLabel('Payment (Robux / USD / other)').setStyle(TextInputStyle.Short).setRequired(true)),
                    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('budget').setLabel('Budget Range').setStyle(TextInputStyle.Short).setRequired(true)),
                    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('deadline').setLabel('Deadline').setStyle(TextInputStyle.Short).setRequired(true)),
                    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('details').setLabel('Scope & Details').setStyle(TextInputStyle.Paragraph).setRequired(true))
                );
            } else {
                modal.addComponents(
                    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('portfolio').setLabel('Portfolio Link').setStyle(TextInputStyle.Short).setRequired(true)),
                    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('rates').setLabel('Rates / Pricing').setStyle(TextInputStyle.Short).setRequired(true)),
                    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('experience').setLabel('Experience / About You').setStyle(TextInputStyle.Paragraph).setRequired(true))
                );
            }

            return interaction.showModal(modal);
        }

        // ── Modal submit → Review channel ───────────────────────────────────
        if (interaction.isModalSubmit() && interaction.customId.startsWith('modal_')) {
            const [, type, role] = interaction.customId.split('_');
            const chan = await client.channels.fetch(REVIEW_CHANNELS[type]).catch(() => null);
            if (!chan) return interaction.reply({ content: 'Review channel not found.', ephemeral: true });

            const embed = new EmbedBuilder()
                .setAuthor({ name: interaction.user.tag, iconURL: interaction.user.displayAvatarURL() })
                .setTitle(`New ${type.replace('-',' ')} — ${role}`)
                .setColor(type === 'hiring' ? COLORS.hire : COLORS.warning)
                .setTimestamp()
                .setFooter({ text: `UserID:${interaction.user.id}` });

            if (type === 'hiring') {
                embed.addFields(
                    { name: 'Project', value: interaction.fields.getTextInputValue('title') || '—' },
                    { name: 'Payment', value: interaction.fields.getTextInputValue('payment') || '—', inline: true },
                    { name: 'Budget',  value: interaction.fields.getTextInputValue('budget')  || '—', inline: true },
                    { name: 'Deadline',value: interaction.fields.getTextInputValue('deadline')|| '—', inline: true },
                    { name: 'Details', value: '```' + (interaction.fields.getTextInputValue('details') || '—').slice(0,900) + '```' }
                );
            } else {
                embed.addFields(
                    { name: 'Portfolio',  value: interaction.fields.getTextInputValue('portfolio')  || '—' },
                    { name: 'Rates',      value: interaction.fields.getTextInputValue('rates')      || '—', inline: true },
                    { name: 'Experience', value: '```' + (interaction.fields.getTextInputValue('experience') || '—').slice(0,900) + '```' }
                );
            }

            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId(`approve_${type}_${role}_${interaction.user.id}`).setLabel('Approve').setStyle(ButtonStyle.Success),
                new ButtonBuilder().setCustomId(`deny_${type}_${role}_${interaction.user.id}`).setLabel('Decline').setStyle(ButtonStyle.Danger)
            );

            await chan.send({ embeds: [embed], components: [row] });
            await interaction.reply({ content: 'Your submission has been sent for staff review.', ephemeral: true });
        }

    } catch (err) {
        console.error('[INTERACTION ERROR]', err);
        if (!interaction.deferred && !interaction.replied) {
            await interaction.reply({ content: 'An error occurred.', ephemeral: true }).catch(() => {});
        }
    }
});

client.login(token);